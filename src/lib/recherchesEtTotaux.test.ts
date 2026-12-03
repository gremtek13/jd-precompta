import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// UNE RECHERCHE FILTRE L'AFFICHAGE, JAMAIS UN TOTAL — ET C'EST UN TEST QUI LE DIT.
//
// La règle est née d'un défaut réel sur la Balance des comptes : ses totaux débit/crédit portaient
// sur les lignes retenues par la recherche, si bien que taper « 606 » allumait le badge rouge
// « écart … », celui qui signale normalement un brouillon cassé. Une recherche ne doit jamais
// fabriquer une alerte.
//
// Elle a ensuite été écrite dans CLAUDE.md et confiée à la vigilance — exactement ce que ce dépôt a
// appris à ne pas faire (la lecture paginée, trois versions successives d'un scanner faux). Elle a
// donc été violée une seconde fois, sur la LISTE DES DOSSIERS, et dans le sens le plus dangereux :
// `nbAvecAlerte` calculé sur l'ensemble d'après-recherche alimentait la tuile « À jour » sous la
// forme `dossiers.length - nbAvecAlerte`, c'est-à-dire un MÉLANGE des deux ensembles. Plus la
// recherche restreignait, plus ce chiffre montait. Une recherche sans résultat affichait « tous les
// dossiers à jour ».
//
// Ce qui l'avait rendu invisible : « À examiner » et « À jour » totalisaient toujours « Dossiers
// suivis ». Les deux tuiles restaient cohérentes ENTRE ELLES tout en étant fausses toutes les deux —
// et personne ne va vérifier une bonne nouvelle.
//
// POURQUOI LE SCANNER NE PART PAS DE `BarreRecherche`. Première version envisagée : lire
// `affiches={X.length}`, l'écran DÉCLARANT ainsi son ensemble d'après-recherche. Simple, exact, et
// elle aurait manqué le seul défaut réel du dépôt — la liste des dossiers porte un `<input>` à elle
// et pas le composant partagé. Un scanner qui rate la prise qui l'a fait naître est la panne que ce
// dépôt connaît déjà par cœur. Il part donc de `correspondALaRecherche(` lui-même, qu'aucun écran de
// recherche ne peut contourner.
function sources(racine: string): string[] {
  return readdirSync(racine).flatMap((nom) => {
    const chemin = join(racine, nom)
    if (statSync(chemin).isDirectory()) return sources(chemin)
    if (!/\.tsx?$/.test(nom) || nom.includes('.test.')) return []
    return [chemin]
  })
}

function sansCommentaires(texte: string): string {
  return texte.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n')
}

export type LectureRecherche = { ensembles: string[]; nonReconnues: string[] }

// Les littéraux de chaîne sont retirés avant tout comptage de parenthèses : un « ) » dans un message
// d'erreur fausserait sinon l'appariement. Le gabarit interdit le saut de ligne, donc une apostrophe
// française isolée (« l'écran ») ne peut pas se mettre à consommer la suite du fichier.
function sansLitteraux(texte: string): string {
  return texte
    .replace(/'(?:[^'\\\n]|\\.)*'/g, "''")
    .replace(/"(?:[^"\\\n]|\\.)*"/g, '""')
    .replace(/`(?:[^`\\]|\\.)*`/g, '``')
    .replace(/\/\/[^\n]*/g, '')
}

// La déclaration de la ligne `j` enferme-t-elle l'appel de la ligne `i` ? On compte les parenthèses
// depuis le `(` du `.filter(` JUSQU'AU POINT où `correspondALaRecherche` apparaît : un solde encore
// positif signifie que l'appel n'est pas refermé, donc que la recherche est bien dans SON corps.
//
// C'est ce comptage, et non une borne de distance, qui empêche de lier un ensemble déclaré ailleurs.
// Une borne arbitraire est précisément ce qui a rendu faux trois versions successives du scanner de
// lectures paginées ; et un `const` local DANS le corps du filtre (ClientUpload en porte un) suffit
// à mettre en défaut la version naïve qui remonte au `const` le plus proche.
function enfermeLAppel(lignes: string[], j: number, i: number): boolean {
  const depart = lignes[j].search(/\.filter\s*\(/)
  const arrivee = lignes[i].search(/correspondALaRecherche\s*\(/)
  const morceaux = j === i
    ? [lignes[i].slice(depart, arrivee)]
    : [lignes[j].slice(depart), ...lignes.slice(j + 1, i), lignes[i].slice(0, arrivee)]
  let solde = 0
  for (const caractere of sansLitteraux(morceaux.join('\n'))) {
    if (caractere === '(') solde++
    else if (caractere === ')') solde--
  }
  return solde > 0
}

// L'ensemble d'APRÈS-recherche est celui du `.filter(` qui ENFERME chaque `correspondALaRecherche(`.
//
// LA FORME NON RECONNUE EST UNE FAUTE, PAS UN PASSE-DROIT. Si aucun `.filter(` n'enferme l'appel —
// par exemple un prédicat nommé passé plus loin à `.filter` — le scanner ne sait pas lire cet écran
// et le DIT. Rendre zéro serait la panne qui ressemble exactement au succès.
export function lireRecherches(texte: string): LectureRecherche {
  const lignes = sansCommentaires(texte).split('\n')
  const ensembles: string[] = []
  const nonReconnues: string[] = []

  lignes.forEach((ligne, i) => {
    if (!/correspondALaRecherche\s*\(/.test(ligne)) return
    // La DÉFINITION de la fonction n'est pas un usage — sans quoi lib/recherche.ts se signalerait.
    if (/function\s+correspondALaRecherche/.test(ligne)) return

    for (let j = i; j >= 0; j--) {
      const declaration = lignes[j].match(/^\s*const\s+(\w+)\s*=/)
      if (!declaration || !/\.filter\s*\(/.test(lignes[j])) continue
      if (!enfermeLAppel(lignes, j, i)) continue
      ensembles.push(declaration[1])
      return
    }
    nonReconnues.push(ligne.trim())
  })

  return { ensembles: [...new Set(ensembles)], nonReconnues }
}

// Les trois formes interdites, énumérées plutôt que devinées. Ce qui reste LÉGITIME sur cet ensemble
// et ne doit surtout pas être signalé : `X.map(…)` (le rendu des lignes), `X.length === 0` (l'état
// vide), `[...X].sort(…)` (le tri d'affichage) et `affiches={X.length}` — qui est précisément le N du
// compteur « N sur M » et doit suivre la recherche.
function interdits(nom: string): { motif: string; gabarit: RegExp }[] {
  return [
    {
      motif: 'un total calculé sur les lignes retenues par la recherche',
      gabarit: new RegExp(`\\b${nom}\\s*\\.\\s*reduce\\s*\\(`),
    },
    {
      motif: 'un sous-compte calculé sur les lignes retenues par la recherche',
      gabarit: new RegExp(`\\b${nom}\\s*\\.\\s*filter\\s*\\([^()]*(?:\\([^()]*\\)[^()]*)*\\)\\s*\\.\\s*length`),
    },
    {
      motif: 'le M du compteur « N sur M » suit la recherche, donc annonce toujours « N sur N »',
      gabarit: new RegExp(`total=\\{\\s*${nom}\\s*\\.\\s*length\\s*\\}`),
    },
  ]
}

// LE TRI D'UN TABLEAU SUIT LA MÊME RÈGLE (16/11/2026, `lib/triDesTableaux.ts`) : il ordonne l'AFFICHAGE. L'ensemble
// que rend `trierLignes(` ne sert qu'à dessiner les lignes et à donner à une fiche son « précédent / suivant » ; un
// total, un sous-compte ou le M du compteur se prennent sur la liste d'avant le tri. Un total sur des lignes triées
// serait juste aujourd'hui — l'ordre ne change pas une somme —, mais l'ensemble trié est celui d'après la recherche :
// le laisser servir de source à un chiffre, c'est rouvrir la porte que ce fichier ferme.
// L'ensemble trié se lit aussi sous `useMemo(() => trierLignes(…), […])` (CHARGE2-Q1, 30/11/2026) : la forme mémoïsée ne change
// pas ce que l'ensemble est, et un tri mémoïsé que le scanner ne lirait pas lui échapperait.
export function lireTris(texte: string): string[] {
  const noms = [...sansCommentaires(texte).matchAll(/^\s*const\s+(\w+)\s*=\s*(?:useMemo\s*\(\s*\(\s*\)\s*=>\s*)?trierLignes\s*\(/gm)].map((m) => m[1])
  return [...new Set(noms)]
}

// Le contrôle des gardiens (02/12/2026) : trois formes échappaient aux gabarits — l'ensemble RECOPIÉ sous un autre nom
// (`const vues = affichees`, `[...affichees]`, `affichees.slice()`), et la chaîne d'appels qui passe par une autre méthode
// avant le total ou le sous-compte (`affichees.map((l) => l.montant).reduce(…)`, `affichees.filter((l) => f(g(l))).length`,
// des parenthèses imbriquées sur plusieurs niveaux). La chaîne se lit méthode par méthode, parenthèses appariées.
function ensemblesRecopies(corps: string, depart: readonly string[]): string[] {
  const noms = new Set(depart)
  for (let tour = 0; tour < 5; tour++) {
    for (const nom of [...noms]) {
      const motif = new RegExp(`^\\s*const\\s+(\\w+)\\s*=\\s*(?:\\[\\s*\\.\\.\\.\\s*${nom}\\s*\\]|${nom}(?:\\s*\\.\\s*slice\\s*\\(\\s*\\))?)\\s*$`, 'gm')
      for (const m of corps.matchAll(motif)) noms.add(m[1])
    }
  }
  return [...noms]
}

/** Les méthodes appelées en chaîne sur chaque occurrence de `nom` (`length` compté comme une méthode), parenthèses appariées. */
function chainesDAppels(corps: string, nom: string): string[][] {
  const texte = sansLitteraux(corps)
  const sortie: string[][] = []
  for (const m of texte.matchAll(new RegExp(`(?<![\\w.])${nom}\\b`, 'g'))) {
    let i = m.index + m[0].length
    const chaine: string[] = []
    for (;;) {
      const suite = /^\s*\.\s*(\w+)/.exec(texte.slice(i))
      if (!suite) break
      chaine.push(suite[1])
      i += suite[0].length
      const ouvre = /^\s*\(/.exec(texte.slice(i))
      if (!ouvre) continue
      i += ouvre[0].length
      let profondeur = 1
      while (i < texte.length && profondeur > 0) {
        if (texte[i] === '(') profondeur++
        else if (texte[i] === ')') profondeur--
        i++
      }
    }
    if (chaine.length > 0) sortie.push(chaine)
  }
  return sortie
}

export function fautes(texte: string): string[] {
  const corps = sansCommentaires(texte)
  const ensembles = ensemblesRecopies(corps, [...new Set([...lireRecherches(texte).ensembles, ...lireTris(texte)])])
  return ensembles.flatMap((nom) => {
    const chaines = chainesDAppels(corps, nom)
    const parLesChaines = [
      chaines.some((c) => c.includes('reduce')) ? interdits(nom)[0].motif : null,
      chaines.some((c) => { const f = c.indexOf('filter'); return f >= 0 && c.indexOf('length', f) > f }) ? interdits(nom)[1].motif : null,
    ]
    const motifs = new Set([
      ...interdits(nom).filter(({ gabarit }) => gabarit.test(corps)).map(({ motif }) => motif),
      ...parLesChaines.filter((x): x is string => x !== null),
    ])
    return [...motifs].map((motif) => `${nom} : ${motif}`)
  })
}

describe('une recherche filtre l’affichage, jamais un total', () => {
  it('aucun écran ne calcule un chiffre sur les lignes que la recherche a retenues', () => {
    const enFaute = sources('src').flatMap((f) =>
      fautes(readFileSync(f, 'utf8')).map((faute) => `${f} :: ${faute}`),
    )
    expect(enFaute).toEqual([])
  })

  it('et aucun écran de recherche n’échappe à la lecture du scanner', () => {
    // Le pendant du contrôle ci-dessus : il ne peut rendre zéro faute que s'il a su LIRE tous les
    // écrans. Une forme qu'il ne sait pas lire le fait échouer ici, plutôt que passer là-haut.
    const illisibles = sources('src').flatMap((f) =>
      lireRecherches(readFileSync(f, 'utf8')).nonReconnues.map((l) => `${f} :: ${l}`),
    )
    expect(illisibles).toEqual([])
  })

  it('et le scanner voit encore quelque chose — défaut PLANTÉ, pas simple présence', () => {
    // « Le contrôle rend zéro » et « le contrôle est aveugle » se ressemblent trop. On lui donne donc
    // une source SYNTHÉTIQUE portant les trois formes à attraper, dont celle de la liste des dossiers
    // (`X.filter(…).length`), qu'aucune relecture n'avait vue.
    const synthetique = [
      '  const affichees = lignes.filter((l) =>',
      '    correspondALaRecherche([l.libelle, l.montant], recherche),',
      '  )',
      '  const total = affichees.reduce((s, l) => s + l.montant, 0)',
      '  const nbAvecAlerte = affichees.filter(alerte).length',
      '  return <BarreRecherche affiches={affichees.length} total={affichees.length} />',
    ].join('\n')
    expect(fautes(synthetique)).toHaveLength(3)
  })

  // Le contrôle des gardiens (02/12/2026) : le même défaut, replié sur plusieurs lignes, passé par une autre méthode, ou
  // sous un autre nom.
  it('et il voit le total et le sous-compte repliés, en chaîne, ou sur une copie de l’ensemble — défauts PLANTÉS', () => {
    const tete = ['  const affichees = lignes.filter((l) =>', '    correspondALaRecherche([l.libelle], recherche),', '  )']
    const avec = (...l: string[]) => fautes([...tete, ...l].join('\n'))
    const total = 'affichees : un total calculé sur les lignes retenues par la recherche'
    const sousCompte = 'affichees : un sous-compte calculé sur les lignes retenues par la recherche'
    expect(avec('  const total = affichees', '    .reduce((s, l) =>', '      s + l.montant, 0)')).toEqual([total])
    expect(avec('  const total = affichees.map((l) => l.montant).reduce((s, x) => s + x, 0)')).toEqual([total])
    expect(avec('  const nb = affichees.filter((l) => estEnAlerte(l, seuil(l))).length')).toEqual([sousCompte])
    expect(avec('  const nb = affichees', '    .filter((l) =>', '      alerte(l))', '    .length')).toEqual([sousCompte])
    expect(avec('  const vues = affichees', '  const total = vues.reduce((s, l) => s + l.montant, 0)')).toEqual(['vues : un total calculé sur les lignes retenues par la recherche'])
    expect(avec('  const copie = [...affichees]', '  const nb = copie.filter(alerte).length')).toEqual(['copie : un sous-compte calculé sur les lignes retenues par la recherche'])
    // Et leur contrôle : l'ensemble d'avant la recherche, en chaîne ou recopié, reste libre ; la copie triée de l'affichage aussi.
    expect(avec('  const total = lignes.map((l) => l.montant).reduce((s, x) => s + x, 0)', '  const vues = lignes', '  const nb = vues.filter(alerte).length',
      '  const trie = [...affichees].sort(parDate)', '  const premiere = affichees.filter(Boolean)[0]')).toEqual([])
  })

  it('et il laisse passer les usages légitimes du même ensemble', () => {
    // Un scanner qui crie au loup partout finit désactivé, et le dépôt perd la règle avec lui. Ces
    // cinq formes sont correctes : le total porte sur l'ensemble d'AVANT, le N du compteur sur celui
    // d'après, et le reste n'est que de l'affichage.
    const correct = [
      '  const affichees = lignes.filter((l) =>',
      '    correspondALaRecherche([l.libelle], recherche),',
      '  )',
      '  const total = lignes.reduce((s, l) => s + l.montant, 0)',
      '  const nbAvecAlerte = lignes.filter(alerte).length',
      '  const trie = [...affichees].sort((a, b) => a.date.localeCompare(b.date))',
      '  return <BarreRecherche affiches={affichees.length} total={lignes.length} />',
    ].join('\n')
    expect(fautes(correct)).toEqual([])
  })

  it('et il lit les tris branchés — un plancher, pas une simple présence', () => {
    // Huit tableaux branchés le 16/11/2026 : un scanner qui n'en verrait plus aucun rendrait « zéro faute » par cécité.
    const fichiers = sources('src').filter((f) => lireTris(readFileSync(f, 'utf8')).length > 0)
    expect(fichiers.length).toBeGreaterThanOrEqual(8)
  })

  it('et l’ensemble d’un tri ne porte aucun chiffre non plus — défaut PLANTÉ', () => {
    const synthetique = [
      '  const affichees = trierLignes(filtrees, COLONNES, tri)',
      '  const total = affichees.reduce((s, l) => s + l.montant, 0)',
      '  const nb = affichees.filter(alerte).length',
      '  return <BarreRecherche affiches={affichees.length} total={affichees.length} />',
    ].join('\n')
    expect(lireTris(synthetique)).toEqual(['affichees'])
    expect(fautes(synthetique)).toHaveLength(3)
    const correct = [
      '  const affichees = trierLignes(filtrees, COLONNES, tri)',
      '  const total = filtrees.reduce((s, l) => s + l.montant, 0)',
      '  const rang = affichees.findIndex((l) => l.id === ouverte)',
      '  return affichees.map((l) => <Ligne l={l} />)',
    ].join('\n')
    expect(fautes(correct)).toEqual([])
    // La forme mémoïsée se lit comme l'autre, et porte les mêmes fautes.
    const memoise = synthetique.replace('const affichees = trierLignes(filtrees, COLONNES, tri)',
      'const affichees = useMemo(() => trierLignes(filtrees, COLONNES, tri), [filtrees, tri])')
    expect(lireTris(memoise)).toEqual(['affichees'])
    expect(fautes(memoise)).toHaveLength(3)
  })

  it('et une forme qu’il ne sait pas lire est signalée, jamais ignorée', () => {
    // Un prédicat nommé passé plus loin à `.filter` : le scanner ne peut pas relier l'ensemble, donc
    // il le DIT. C'est la seule façon d'empêcher un « zéro faute » obtenu par cécité.
    //
    // LE FILTRE SANS RAPPORT AU-DESSUS EST LE CŒUR DU CAS, pas un décor. Sans lui la mutation qui
    // retire le comptage de parenthèses SURVIT — vérifié, pas supposé : le scanner remonterait alors
    // jusqu'à ce `.filter` étranger et lierait `lignesAnnee` EN SILENCE, ce qui est bien pire que de
    // ne rien lire. C'est la forme exacte qui l'aveugle, comme la lecture nue coincée entre deux
    // lectures paginées l'est pour son voisin.
    const inconnue = [
      '  const lignesAnnee = lignes.filter((l) => anneeDe(l.date) === annee)',
      '  const estTrouve = (l) => correspondALaRecherche([l.libelle], recherche)',
    ].join('\n')
    expect(lireRecherches(inconnue).ensembles).toEqual([])
    expect(lireRecherches(inconnue).nonReconnues).toHaveLength(1)
  })
})
