import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { ECRITURES_DES_SORTIES_PREVUES } from './rolesDeLaSortie'

// LA LIGNE DE L'ÉCRITURE DE LA SORTIE D'UN BIEN, DITE AU MODÈLE (edge-agent-comptable-5001#1). Une telle ligne ne cite que
// `sortie_id` (la n° 30, `ecritures_des_sorties`), que le bloc PIÈCES DE VENTE ne juge pas encore (EN_ATTENTE_DE_L_ASSISTANT,
// agentComptablePiecesDeVente.test.ts) : elle part sans libellé ni source — son libellé porte le nom du bien, un texte du cabinet.
// La description de `lister_ecritures` disait d'une ligne sans libellé qu'elle est « l'écriture restée d'une pièce supprimée » :
// le modèle aurait pris la sortie d'un bien pour une rupture. Elle le dit désormais, le drapeau des sorties levé seulement.
//
// Ce test évalue la description telle que la source l'assemble — chaque constante qu'elle lit prise à sa valeur, celle des
// sorties jouée dans les deux états — et rejoue le bloc sur une ligne de sortie : la phrase n'est vraie que tant qu'il la tait.

const SOURCE = readFileSync(new URL('../../supabase/functions/agent-comptable/index.ts', import.meta.url), 'utf8')

const PHRASE = ' Une ligne de l\'écriture de la sortie d\'un bien du registre (cédé, mis au rebut ou repris par l\'exploitant ; datée du '
  + 'jour de la sortie, sur le compte des dotations, le 28… et le compte du bien, le 657… et, selon le cas, le 757… face au 462… ou '
  + 'au compte de l\'exploitant) part aussi sans libellé : il porte le nom du bien saisi par le cabinet, qui n\'est pas transmis — '
  + 'ce n\'est pas l\'écriture restée d\'une pièce supprimée.'

/** La valeur d'une constante booléenne de l'assistant : une ligne exactement, `true` ou `false`. */
function constante(nom: string): boolean {
  const trouvees = [...SOURCE.matchAll(new RegExp(`^const ${nom} = (true|false)$`, 'gm'))]
  expect(trouvees.length, `la constante \`${nom}\` de l’assistant est introuvable, ambiguë ou d’une autre forme`).toBe(1)
  return trouvees[0][1] === 'true'
}

/** L'expression de la description d'un outil de `TOOLS`, et les constantes qu'elle lit. */
function expressionDeLaDescription(outil: string): { texte: string; constantes: string[] } {
  const sf = ts.createSourceFile('agent-comptable.ts', SOURCE, ts.ScriptTarget.Latest, true)
  const trouvees: ts.Expression[] = []
  const visiter = (n: ts.Node): void => {
    if (ts.isObjectLiteralExpression(n)) {
      const propriete = (cle: string) => n.properties.find((p): p is ts.PropertyAssignment =>
        ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text === cle)
      const nom = propriete('name')?.initializer
      const description = propriete('description')?.initializer
      if (nom && ts.isStringLiteral(nom) && nom.text === outil && description) trouvees.push(description)
    }
    ts.forEachChild(n, visiter)
  }
  visiter(sf)
  expect(trouvees.length, `l’outil « ${outil} » introuvable ou en double — garde à remettre à jour`).toBe(1)
  const constantes = new Set<string>()
  const lire = (n: ts.Node): void => { if (ts.isIdentifier(n)) constantes.add(n.text); ts.forEachChild(n, lire) }
  lire(trouvees[0])
  return { texte: trouvees[0].getText(sf), constantes: [...constantes] }
}

/** La description évaluée : chaque constante à sa valeur dans la source, sauf celles que `etats` force. */
function description(outil: string, etats: Readonly<Record<string, boolean>> = {}): string {
  const { texte, constantes } = expressionDeLaDescription(outil)
  const valeurs = constantes.map((c) => (c in etats ? etats[c] : constante(c)))
  const js = ts.transpileModule(`const __description = (${texte})`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  return new Function(...constantes, `"use strict";\n${js}\nreturn __description`)(...valeurs) as string
}

// Le bloc PIÈCES DE VENTE, transpilé puis exécuté SEUL (comme agentComptablePiecesDeVente.test.ts le fait).
interface Bloc {
  RATTACHEMENTS_D_UNE_LIGNE: readonly string[]
  libelleEtSource: (ligne: Record<string, unknown>, ventes: unknown, sante: boolean) => { libelle: string | null; source: string | null }
  ecritureVueParLeModele: (ligne: Record<string, unknown>, ventes: unknown, sante: boolean) => Record<string, unknown>
}
function leBloc(): Bloc {
  const debut = '// ── DÉBUT PIÈCES DE VENTE'
  const fin = '// ── FIN PIÈCES DE VENTE'
  expect(SOURCE.split(debut).length - 1, `« ${debut} » introuvable ou en double`).toBe(1)
  expect(SOURCE.split(fin).length - 1, `« ${fin} » introuvable ou en double`).toBe(1)
  const code = SOURCE.slice(SOURCE.indexOf(debut), SOURCE.indexOf(fin))
  const js = ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  return new Function(`"use strict";\n${js}\nreturn { RATTACHEMENTS_D_UNE_LIGNE, libelleEtSource, ecritureVueParLeModele }`)() as Bloc
}

describe('lister_ecritures : la ligne de la sortie d’un bien n’est pas une ligne restée d’une pièce supprimée', () => {
  it('le drapeau de l’assistant redit celui de l’application, et la description d’aujourd’hui porte la phrase, une fois', () => {
    expect(constante('ECRITURES_DES_SORTIES_PREVUES')).toBe(ECRITURES_DES_SORTIES_PREVUES)
    expect(expressionDeLaDescription('lister_ecritures').constantes).toContain('ECRITURES_DES_SORTIES_PREVUES')
    const aujourdhui = description('lister_ecritures')
    expect(aujourdhui.split(PHRASE).length - 1).toBe(ECRITURES_DES_SORTIES_PREVUES ? 1 : 0)
  })

  it('levé, la phrase suit celle de la ligne rattachée à rien ; baissé, la description d’hier, au caractère près', () => {
    const levee = description('lister_ecritures', { ECRITURES_DES_SORTIES_PREVUES: true })
    const baissee = description('lister_ecritures', { ECRITURES_DES_SORTIES_PREVUES: false })
    expect(levee).toContain(PHRASE)
    expect(levee.indexOf(PHRASE)).toBeGreaterThan(levee.indexOf('Une ligne rattachée à rien (l\'écriture restée d\'une pièce supprimée) n\'a pas de libellé.'))
    expect(baissee).not.toContain('sortie d\'un bien')
    expect(baissee).toBe(levee.replace(PHRASE, ''))
    // Les autres constantes jouent comme hier : la phrase ne dépend que de la sienne.
    for (const inventaire of [true, false]) {
      expect(description('lister_ecritures', { ECRITURES_DES_SORTIES_PREVUES: true, INVENTAIRE_EXPORTE: inventaire })).toContain(PHRASE)
      expect(description('lister_ecritures', { ECRITURES_DES_SORTIES_PREVUES: false, INVENTAIRE_EXPORTE: inventaire })).not.toContain(PHRASE)
    }
  })

  it('la ligne qui ne cite que sa sortie part sans libellé ni source, le nom du bien jamais transmis', () => {
    const bloc = leBloc()
    // La phrase n'est vraie que tant que le bloc tait la sortie : le jour où il la nommera, elle se reprend.
    expect(bloc.RATTACHEMENTS_D_UNE_LIGNE, 'le bloc nomme désormais la sortie : la phrase de lister_ecritures est à reprendre').not.toContain('sortie_id')
    const nomDuBien = 'Échographe du cabinet (cédé au Dr Fictif)'
    const ligne: Record<string, unknown> = {
      ...Object.fromEntries(bloc.RATTACHEMENTS_D_UNE_LIGNE.map((c) => [c, null])),
      date: '2026-07-01', compte: '657000', libelle: `Sortie : ${nomDuBien}`, sens: 'debit', montant: 1200, piece_id: null,
      pieces: null, lignes_bancaires: null, operations_caisse: null, ecritures_libres: null,
      sortie_id: 'c1000000-0000-4000-8000-000000000001',
    }
    const ventes = { factures: new Map(), encaissements: new Map(), classes: new Set() }
    for (const sante of [false, true]) {
      for (const lues of [null, ventes]) {
        expect(bloc.libelleEtSource(ligne, lues, sante)).toEqual({ libelle: null, source: null })
        const vue = bloc.ecritureVueParLeModele(ligne, lues, sante)
        expect(vue.libelle).toBeNull()
        expect(JSON.stringify(vue)).not.toContain('Échographe')
        expect(JSON.stringify(vue)).not.toContain('sortie')
      }
    }
  })
})
