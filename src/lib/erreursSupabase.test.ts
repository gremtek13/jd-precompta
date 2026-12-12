import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// LE MOTIF NE SE CHERCHE PAS À LA MAIN, IL EST INTERDIT PAR UN TEST.
//
// `catch (err) { err instanceof Error ? err.message : repli }` est faux dès que l'erreur vient de
// la base : sur le chemin non levant, supabase-js rend `JSON.parse(body)`, un objet NU (voir
// lib/messageErreur.ts pour la citation de la source). Le test échoue, le repli s'affiche, et la
// raison est jetée — sans que rien ne casse, puisque le repli est plausible. Quarante-cinq sites le
// faisaient ; c'est exactement le défaut que `extraireErreurFonction` avait déjà corrigé pour les
// Edge Functions, revenu par l'autre porte.
//
// Une règle écrite dans CLAUDE.md et confiée à la vigilance revient toujours : le dépôt en tient
// déjà trois exemples (la lecture paginée, trois fois de suite). D'où ce contrôle, qui n'admet
// aucune exception sur `src/` — il n'y existe aucun cas où cette forme soit correcte, puisque
// `messageErreur` traite les deux formes par la même branche.
//
// ET « TOUTE SOURCE DE PRODUCTION » ÉTAIT FAUX : IL S'ARRÊTAIT À `src/` (corrigé le 22/09/2026).
// C'est la troisième fois de la journée qu'un contrôle de ce dépôt promet un périmètre qu'il n'a
// pas, et la famille est nommée ailleurs : une mise en garde écrite au-dessus d'un code qui ne la
// tient pas. Le ternaire interdit vit HUIT fois dans les Edge Functions.
//
// MAIS LE PORTER TEL QUEL Y SERAIT FAUX, et c'est la mesure qui le dit plutôt qu'une intuition.
// Ce qui rend ce ternaire dangereux n'est pas sa forme, c'est qu'une valeur NUE puisse l'atteindre —
// et une valeur nue n'arrive dans un `catch` que si quelqu'un l'a LEVÉE. Compté :
//
//   • `src/`            — 52 `throw new …` contre **41 `throw <erreur Supabase>` NUS**
//                         (`throw error`, `throw insertError`, `throw uploadError`…). Le ternaire y
//                         était donc réellement faux, quarante-cinq fois.
//   • Edge Functions    — 12 `throw`, **toutes `new Error`, zéro nue**, et aucun `Promise.reject`.
//                         Les huit ternaires y sont inoffensifs — par cette propriété-là, et par
//                         aucune autre.
//
// LE CONTRÔLE PORTE DONC SUR LA PRÉCONDITION plutôt que sur le symptôme : côté Edge Functions, rien
// ne doit être levé qui ne soit un `new …`. C'est ce qui rend les huit ternaires sûrs, et c'était
// jusqu'ici VRAI sans être GARDÉ — donc indiscernable d'un dépôt où le premier
// `if (error) throw error` écrit demain transformerait « new row violates row-level security
// policy » en « [object Object] », sur le côté où rien ne recharge et où le diagnostic passe par
// les logs de production. Le remède y est le même qu'ailleurs : `throw new Error(error.message)`.
//
// POURQUOI LES HUIT NE SONT PAS RÉÉCRITS, écrit plutôt que laissé deviner : le code déployé est
// CORRECT aujourd'hui, et le corriger demanderait sept redéploiements — chacun avec son `verify_jwt`
// à relire, sa comparaison avant écrasement et son aller-retour. Ce dépôt a déjà payé un drapeau
// `verify_jwt` retourné en silence. On ne court pas ce risque pour un défaut qui ne peut pas
// survenir ; on interdit ce qui le ferait survenir.
function sources(racine: string): string[] {
  return readdirSync(racine).flatMap((nom) => {
    const chemin = join(racine, nom)
    if (statSync(chemin).isDirectory()) return sources(chemin)
    if (!/\.tsx?$/.test(nom) || nom.includes('.test.')) return []
    return [chemin]
  })
}

// Le ternaire fautif, et LUI SEUL. `if (err instanceof Error)` reste légitime — journaliser une
// pile, par exemple. Ce qui est interdit est de faire dépendre le MESSAGE AFFICHÉ de l'héritage.
const TERNAIRE_FAUTIF = /(\w+(?:\.\w+)*)\s+instanceof\s+Error\s*\?\s*\1\.message\s*:/g

function fautifs(texte: string): string[] {
  // Les lignes de commentaire sont écartées : `messageErreur.ts` et ce fichier CITENT le motif pour
  // l'expliquer, et une citation n'est pas un défaut.
  return texte.split('\n')
    .filter((ligne) => !/^\s*(\/\/|\*|\/\*)/.test(ligne))
    .filter((ligne) => { TERNAIRE_FAUTIF.lastIndex = 0; return TERNAIRE_FAUTIF.test(ligne) })
}

/**
 * Une valeur LEVÉE qui n'est pas construite sur place — `throw error`, `throw insertError`…
 *
 * C'est la seule façon dont un objet Postgrest NU atteint un `catch`, donc la précondition qui
 * décide. `throw new …` et `throw json(…)` (un appel, qui construit sa valeur) sont écartés ; tout
 * le reste est signalé, parce qu'une forme non prévue doit tomber du côté SIGNALÉ.
 */
const THROW_NU = /\bthrow\s+(?!new\b)([A-Za-z_$][\w$]*)\s*(?![\w$(])/g

function levesNues(texte: string): string[] {
  return texte.split('\n')
    .filter((ligne) => !/^\s*(\/\/|\*|\/\*)/.test(ligne))
    .filter((ligne) => { THROW_NU.lastIndex = 0; return THROW_NU.test(ligne) })
}

describe('aucune erreur Supabase ne repasse par `instanceof Error`', () => {
  it('le dépôt entier est propre', () => {
    const enFaute = sources('src').flatMap((f) =>
      fautifs(readFileSync(f, 'utf8')).map((ligne) => `${f} :: ${ligne.trim()}`),
    )
    expect(enFaute).toEqual([])
  })

  it('et le scanner voit encore quelque chose — défaut PLANTÉ, pas simple présence', () => {
    // « Le contrôle rend zéro » et « le contrôle est aveugle » se ressemblent trop : c'est la panne
    // qui a laissé passer trois versions successives du scanner de lectures paginées. On lui donne
    // donc une source SYNTHÉTIQUE portant la forme exacte à attraper, plus deux cas voisins qu'il ne
    // doit PAS attraper — sans quoi un scanner qui crie au loup partout passerait aussi ce test.
    const synthetique = [
      "    setError(err instanceof Error ? err.message : 'Une erreur est survenue.')",
      '    if (err instanceof Error) console.error(err.stack)',
      "    setError(messageErreur(err, 'Une erreur est survenue.'))",
      '    // setError(err instanceof Error ? err.message : repli)',
    ].join('\n')
    expect(fautifs(synthetique)).toHaveLength(1)
    expect(fautifs(synthetique)[0]).toContain('setError(err instanceof Error')
  })

  it("et il n'attrape pas non plus une variable différente de part et d'autre", () => {
    // `a instanceof Error ? b.message : …` n'est pas ce motif-ci : le `\1` du gabarit l'exige
    // identique. Une forme trop large signalerait du code correct et finirait désactivée.
    expect(fautifs("setError(a instanceof Error ? b.message : 'repli')")).toEqual([])
  })
})

// ET LE TERNAIRE N'ÉTAIT QU'UNE FORME DU DÉFAUT (25/09/2026). `ImmobilisationsTab` écrivait
// `if (err instanceof Error && /duplicate|unique/i.test(err.message))` : la même dépendance du message
// affiché à l'héritage, sous une forme que le gabarit du ternaire ne voit pas. La violation d'unicité
// y arrivait par `throw insertError`, un objet NU — la phrase prévue pour ce cas n'a donc JAMAIS pu
// s'afficher, et l'opérateur lisait « duplicate key value violates unique constraint ».
//
// D'où la règle large : dans `src/`, aucun `instanceof Error` hors des sites inscrits ci-dessous, chacun
// avec la raison pour laquelle la valeur testée y est RÉELLEMENT une `Error` — et un NOMBRE, parce
// qu'un fichier dispensé l'est pour ses sites connus et pas pour le suivant (la leçon de `datesUtc`).
// Une de plus est une rechute, une de moins une raison morte.
//
// Le dernier site, `invokeErreur.ts`, est parti le 12/12/2026 : le message d'une Error n'y est plus jamais rendu (l'anglais de
// supabase-js), la connexion perdue s'y reconnaît à son nom — la liste est vide, et une entrée nouvelle y porte sa raison.
const INSTANCEOF_ADMIS: Record<string, { nombre: number; raison: string }> = {}

const INSTANCEOF_ERROR = /\binstanceof\s+Error\b/g

function instanceofErrors(texte: string): number {
  return texte.split('\n')
    .filter((ligne) => !/^\s*(\/\/|\*|\/\*)/.test(ligne))
    .reduce((n, ligne) => n + (ligne.match(INSTANCEOF_ERROR)?.length ?? 0), 0)
}

describe('`instanceof Error` ne décide de rien dans `src/`, hors des sites inscrits', () => {
  it('chaque site est inscrit, au nombre près', () => {
    const vus: Record<string, number> = {}
    for (const f of sources('src')) {
      const n = instanceofErrors(readFileSync(f, 'utf8'))
      if (n > 0) vus[f] = n
    }
    expect(vus).toEqual(Object.fromEntries(Object.entries(INSTANCEOF_ADMIS).map(([f, a]) => [f, a.nombre])))
  })

  it('et il voit la forme qui a échappé au ternaire — défaut PLANTÉ', () => {
    expect(instanceofErrors("      if (err instanceof Error && /duplicate|unique/i.test(err.message)) {")).toBe(1)
    expect(instanceofErrors("      // if (err instanceof Error && …) — cité pour l'expliquer")).toBe(0)
    expect(instanceofErrors('      if (erreur.code === "23505") {')).toBe(0)
  })
})

describe('et rien de NU n’est levé dans une Edge Function', () => {
  const fonctions = sources('supabase/functions')

  it('le balayage atteint bien les fonctions — sinon « zéro » ne voudrait rien dire', () => {
    // Avec zéro faute réelle, « le scanner rend zéro » et « le scanner lit le mauvais dossier » sont
    // rigoureusement indiscernables. Cette borne-ci est donc la seule chose qui distingue les deux.
    expect(fonctions.length).toBeGreaterThanOrEqual(12)
    const leves = fonctions.reduce(
      (n, f) => n + (readFileSync(f, 'utf8').match(/\bthrow\s+new\b/g)?.length ?? 0), 0,
    )
    expect(leves).toBeGreaterThanOrEqual(10)
  })

  it('aucune valeur nue levée', () => {
    const enFaute = fonctions.flatMap((f) =>
      levesNues(readFileSync(f, 'utf8')).map((ligne) => `${f} :: ${ligne.trim()}`),
    )
    expect(
      enFaute,
      'une valeur nue levée est la seule façon dont un objet Postgrest atteint un `catch` — ' +
        'et les huit `instanceof Error ?` de ces fonctions n’y survivraient pas',
    ).toEqual([])
  })

  it('le scanner de levées voit ce qu’il doit voir, et rien d’autre — défaut PLANTÉ', () => {
    const synthetique = [
      '    if (insertError) throw insertError',
      '    throw new Error(`Liste des factures échouée (${resp.status}).`)',
      '    if (error) throw new Error(error.message)',
      '    // if (error) throw error',
      '    throw json({ error: "raté" }, 500)',
    ].join('\n')
    expect(levesNues(synthetique)).toHaveLength(1)
    expect(levesNues(synthetique)[0]).toContain('throw insertError')
  })

  it('et il attrape aussi la forme RÉELLE de `src/`, qui est celle qu’on interdit ici', () => {
    // Les 41 levées nues de `src/` sont la preuve que cette forme n'a rien de théorique : elle est
    // le formatage NORMAL de ce dépôt, simplement légitime là-bas puisque `messageErreur` la
    // rattrape. Ce cas garde que le scanner reconnaît bien cette forme-là.
    expect(levesNues('  if (uploadError) throw uploadError\n')).toHaveLength(1)
    expect(levesNues('  throw erreurDeja\n')).toHaveLength(1)
  })
})

// LE MESSAGE BRUT D'UNE ERREUR NE S'AFFICHE PAS (12/12/2026). Huit relectures d'écran du même jour ont trouvé « TypeError: Failed to
// fetch », « Load failed », « NetworkError when attempting to fetch resource » affichés au cabinet ou au praticien : l'écran recopiait
// `error.message`, ou `String(err)`, au lieu de passer par `messageErreur`, `extraireErreurFonction` ou une phrase de
// `lib/coupureDuReseau.ts`, qui traduisent une connexion coupée (et un morceau de l'application non chargé) à la source. D'où ce
// contrôle : dans `src/` (hors des tests et de leurs fabriques), aucune lecture du message d'une variable d'erreur — `e`, `ex`, `err`,
// `error`, `erreur`, ou un nom qui finit en `Error`, `Err`, `Erreur` —, ni `String(err)`, ni `${err}`, sauf là où le texte ne
// s'affiche pas tel quel, reconnu à la ligne :
//   - `throw new Error(…)` : le texte composé est relevé par un `catch` qui le passe à `messageErreur`, qui y remplace le fragment du
//     moteur (`remplacerLaCoupure`) ;
//   - un journal (`console.…`) ;
//   - une comparaison (`===`, `!==`, `.includes(`, `.startsWith(`, `.test(…)`, `typeof`) : le message décide, il ne s'affiche pas.
// Toute autre ligne est inscrite ci-dessous, par fichier, avec sa raison et son NOMBRE ; un fichier qu'un autre chantier édite le
// même jour garde la sienne « À CORRIGER ».
const LECTURE_DU_MESSAGE_BRUT = new RegExp(
  String.raw`(?<![\w.$?])(?:e|ex|err|erreur|error|[A-Za-z]*(?:Error|Err|Erreur))\??\.message\b`
    + String.raw`|\bString\((?:e|ex|err|erreur|error|[A-Za-z]*(?:Error|Err|Erreur))\)`
    + String.raw`|\$\{(?:e|ex|err|erreur|error)\}`,
  'g',
)
const LIGNES_QUI_N_AFFICHENT_PAS = [
  /\bthrow new Error\(/, /\bconsole\.\w+\(/, /\.message\s*[!=]==/, /[!=]==\s*[\w?.]+\.message\b/,
  /\.message\.(?:includes|startsWith|endsWith)\(/, /\.test\([^)]*\.message/, /typeof\s+[\w?.]+\.message/,
]

function messagesBruts(texte: string): number {
  return texte.split('\n')
    .filter((ligne) => !/^\s*(\/\/|\*|\/\*)/.test(ligne))
    .filter((ligne) => !LIGNES_QUI_N_AFFICHENT_PAS.some((m) => m.test(ligne)))
    .reduce((n, ligne) => n + (ligne.match(LECTURE_DU_MESSAGE_BRUT)?.length ?? 0), 0)
}

const MESSAGES_BRUTS_ADMIS: Record<string, { nombre: number; raison: string }> = {
  'src/lib/copieDesFichiersLecture.ts': { nombre: 2, raison: '`LecturePartielle` et `PlafondAtteint`, classes du module, portent une phrase française ; le reste passe `messageErreur`' },
  'src/lib/lectureComplete.ts': { nombre: 1, raison: 'le refus RENDU par la base ; la coupure est traduite dans la même expression (`COUPURE_D_UNE_LECTURE`)' },
  'src/lib/paiementParLaCaisseEcran.ts': { nombre: 1, raison: 'un texte confronté aux gabarits des refus de la base, jamais affiché' },
  'src/lib/pieceCiteeParUneEcritureLibre.ts': { nombre: 1, raison: 'un texte confronté au refus de la garde, jamais affiché' },
  'src/lib/receptionParLeClient.ts': { nombre: 1, raison: '`erreur` est la chaîne rendue par `extraireErreurFonction`, déjà en français' },
  'src/lib/statutsLus.ts': { nombre: 2, raison: '`erreur` est la phrase de la fonction (une chaîne), déjà en français' },
  'src/pages/dossier/AlerteHausseDuChiffreDAffaires.tsx': { nombre: 1, raison: 'l’état de l’écran, dont le message est composé par le module ou par `messageErreur`' },
  // À CORRIGER : écrans qu'un autre chantier édite le 12/12/2026 ; leur ligne passera `messageErreur` après lui.
  'src/pages/ClientInformations.tsx': { nombre: 1, raison: 'À CORRIGER : `setError(erreur.message)`' },
  'src/pages/EquipePage.tsx': { nombre: 1, raison: 'À CORRIGER : `window.alert(error.message)`' },
  'src/pages/dossier/PiecesTab.tsx': { nombre: 2, raison: 'À CORRIGER : `window.alert(error.message)` ; et `e.message` d’un échec du lot, composé par `messageErreur`' },
  'src/pages/dossier/DocumentsTab.tsx': { nombre: 3, raison: 'À CORRIGER : `insertError?.message` ; `e.message` d’un échec du lot et `${erreur}` du texte lu, composés par `messageErreur`' },
}

describe('le message brut d’une erreur ne s’affiche pas : il passe `messageErreur` ou ses sœurs', () => {
  const fichiers = sources('src').filter((f) => !f.startsWith(join('src', 'test')))

  it('chaque lecture du message brut est inscrite, au nombre près', () => {
    const vus: Record<string, number> = {}
    for (const f of fichiers) {
      const n = messagesBruts(readFileSync(f, 'utf8'))
      if (n > 0) vus[f] = n
    }
    expect(vus).toEqual(Object.fromEntries(Object.entries(MESSAGES_BRUTS_ADMIS).map(([f, a]) => [f, a.nombre])))
  })

  it('le balayage atteint les écrans — sinon « rien d’inscrit de plus » ne voudrait rien dire', () => {
    expect(fichiers.length).toBeGreaterThanOrEqual(500)
    const passages = fichiers.reduce((n, f) => n + (readFileSync(f, 'utf8').match(/\bmessageErreur\(/g)?.length ?? 0), 0)
    expect(passages).toBeGreaterThanOrEqual(300)
  })

  it('il voit les formes qui affichaient l’anglais, et laisse ce qui n’affiche pas — défaut PLANTÉ', () => {
    expect(messagesBruts('        setErreur(error.message)')).toBe(1)
    expect(messagesBruts('      window.alert(`Refusé : ${err.message}`)')).toBe(1)
    expect(messagesBruts('  return { erreur: insertError?.message ?? null }')).toBe(1)
    expect(messagesBruts('    setErreur(String(err))')).toBe(1)
    expect(messagesBruts('    setErreur(`Échec : ${e}`)')).toBe(1)
    expect(messagesBruts('    setErreur(messageErreur(error))')).toBe(0)
    expect(messagesBruts('  if (error) throw new Error(error.message)')).toBe(0)
    expect(messagesBruts("  if (error) console.warn('raté :', error.message)")).toBe(0)
    expect(messagesBruts("  if (erreur.message === REFUS) return null")).toBe(0)
    expect(messagesBruts('    {p.erreur.message}')).toBe(0)
    expect(messagesBruts('    // setErreur(error.message)')).toBe(0)
  })
})
