import ts from 'typescript'
import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// LE MESSAGE D'UNE ERREUR REÇUE NE SORT PAS D'UNE EDGE FUNCTION (25/12/2026). La règle du lot 4 (CLAUDE.md, « Une réponse perdue
// n'est pas un échec ») : côté Edge Functions, ni message de la base, du stockage, du service d'authentification, d'AWS, du modèle
// ou d'un prestataire à l'écran ni au journal — le code ou le statut seul (`citationDeLErreur`, src/lib/citationDeLErreur.ts). Elle
// n'était tenue que fonction par fonction, par des relectures (extract-piece, create-cabinet, send-email le 12/12/2026) ; aucun
// scanner ne la gardait : erreursSupabase.test.ts et erreursDesFonctions.test.ts lisent les ÉCRANS (src/), qui ont le droit de
// dire le message d'une erreur de la base par `messageErreur`, et le harnais HTTP ne cherchait dans les réponses et les journaux
// que les secrets et les valeurs de pièce (`fuitesDans`), jamais le texte d'une panne. Le relevé du 25/12/2026 en a trouvé une
// soixantaine, dont « La facture n'a pas pu être lue (${erreurFacture.message}) ».
//
// LE RELEVÉ part de TOUTES les fonctions (`supabase/functions/*/index.ts`, un dossier sans `index.ts` est une faute) et lit, par
// l'analyseur de TypeScript, chaque EXPRESSION — jamais la ligne, jamais un commentaire :
//   1. chaque accès `.message`, `.details`, `.hint` — les trois champs d'une erreur de PostgREST — (ou `["message"]`…). Il est une LECTURE, admise, quand son
//      expression ne sert qu'à reconnaître : comparée (`===`, `!==`), testée (`/…/.test(x.message)`, `x.message.startsWith(…)`,
//      `includes`, `endsWith`, `match`), ou son type lu (`typeof`) — au travers d'un `??` ou de parenthèses. Toute autre forme —
//      un gabarit, une propriété, un `return`, une affectation, un argument — la fait SORTIR, et c'est une faute, sauf exception ;
//   2. chaque variable d'un `catch` (une exception, dont le message est celui du moteur ou du SDK) passée telle quelle à
//      `console.*`, dans un gabarit (`${err}`), à `String(…)` ou à `JSON.stringify(…)` : une faute, sans exception ;
//   3. de même l'erreur d'un résultat attendu (`const { error: x } = await …`), et, pour les deux, une propriété de l'objet
//      qu'une réponse sérialise (`json({ error: x })`) : une faute, sans exception (relecture adverse du 25/12/2026) ;
//   4. un champ REÇU qui peut porter un texte sans être un message — le `code` d'une erreur, l'`error`, le `msg` ou
//      l'`error_description` du corps JSON d'une réponse reçue — qui sort tel quel, ou par une variable, sans que sa FORME soit
//      jugée par une expression régulière (le filtre de `citationDeLErreur`) : une faute, sauf exception nommée et comptée
//      (`CHAMPS_RECUS_ADMIS` ; relecture adverse du 25/12/2026, send-email et evaluer-extraction).
// Chaque exception porte la fonction, un extrait de l'instruction qui la porte, sa raison et son NOMBRE exact : une occurrence de
// plus ou de moins se voit, et une exception qui ne sert plus est une faute. Un plancher (le nombre de lectures admises) distingue
// « zéro faute » d'« aveugle », et un défaut planté dans une copie en mémoire doit être vu.
//
// LES RAISONS RECONNUES. Un refus définitif de la base que l'opérateur peut corriger se dit sous une phrase de la fonction,
// reconnu au code ET à sa raison au mot près — jamais à l'aveugle : chaque constante de `RAISONS_RECONNUES` se confronte ici au
// `raise exception` qui la lève dans l'export (supabase/schema/).
//
// LIMITE ADMISE : le scanner suit l'expression, pas la valeur. Une erreur entière rangée dans une autre variable, ou un message
// lu dans une variable puis recopié loin d'elle, lui échappent ; le harnais HTTP (src/test/contratsFonctions.ts) juge en
// plus qu'aucun message d'une panne posée ne revient dans une réponse ni dans un journal.

const RACINE = new URL('../../supabase/functions/', import.meta.url)
const SCHEMA = new URL('../../supabase/schema/', import.meta.url)
const PROPRIETES = new Set(['message', 'details', 'hint'])
const METHODES_DE_RECONNAISSANCE = new Set(['startsWith', 'endsWith', 'includes', 'match', 'test', 'search'])

interface Source { fonction: string; texte: string }
interface Sortie { fonction: string; ligne: number; instruction: string }
interface Exception { fonction: string; extrait: string; nombre: number; raison: string }

function sources(): Source[] {
  return readdirSync(RACINE, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()
    .map((fonction) => ({ fonction, texte: readFileSync(new URL(`${fonction}/index.ts`, RACINE), 'utf8') }))
}

/** Le nœud qui porte la valeur, au-delà des parenthèses, des `as`, des `!` et de la branche droite d'un `??`. */
function porteur(n: ts.Node): ts.Node {
  let courant = n
  for (;;) {
    const p = courant.parent
    if (ts.isParenthesizedExpression(p) || ts.isAsExpression(p) || ts.isNonNullExpression(p)) courant = p
    else if (ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken) courant = p
    else return courant
  }
}

/** Vrai si l'accès ne sert qu'à reconnaître : comparé, testé, ou son type lu. */
function lectureSeule(acces: ts.Node): boolean {
  const n = porteur(acces)
  const p = n.parent
  if (ts.isTypeOfExpression(p)) return true
  if (ts.isBinaryExpression(p)) {
    return [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken,
      ts.SyntaxKind.ExclamationEqualsToken].includes(p.operatorToken.kind)
  }
  // `x.message.startsWith(…)` : la méthode est appelée SUR le message.
  if (ts.isPropertyAccessExpression(p) && p.expression === n && METHODES_DE_RECONNAISSANCE.has(p.name.text)) {
    return ts.isCallExpression(p.parent) && p.parent.expression === p
  }
  // `/…/.test(x.message)` : le message est l'argument d'un test.
  if (ts.isCallExpression(p) && p.arguments.includes(n as ts.Expression) && ts.isPropertyAccessExpression(p.expression)) {
    return p.expression.name.text === 'test' || p.expression.name.text === 'search'
  }
  return false
}

function instructionDe(n: ts.Node, sf: ts.SourceFile): string {
  let courant: ts.Node = n
  while (courant.parent && !ts.isSourceFile(courant.parent) && !ts.isBlock(courant.parent) && !ts.isCaseClause(courant.parent)) {
    courant = courant.parent
  }
  return courant.getText(sf).replace(/\s+/g, ' ')
}

/** Une expression sans ses parenthèses. */
function sansParentheses(e: ts.Expression): ts.Expression {
  let x = e
  while (ts.isParenthesizedExpression(x)) x = x.expression
  return x
}

/** Vrai si l'objet littéral `o` est, directement, un argument de `json(…)`, `Response.json(…)` ou `new Response(…)`. */
function objetDUneReponse(o: ts.Node): boolean {
  const p = o.parent
  if (!(ts.isCallExpression(p) || ts.isNewExpression(p)) || !p.arguments?.includes(o as ts.Expression)) return false
  const appel = p.expression
  return (ts.isIdentifier(appel) && (appel.text === 'json' || appel.text === 'Response'))
    || (ts.isPropertyAccessExpression(appel) && ts.isIdentifier(appel.expression) && appel.expression.text === 'Response')
}

/** Vrai si la valeur que porte `porte` sort telle quelle : un gabarit, String, JSON.stringify, console, une réponse. */
function sortNu(porte: ts.Node): boolean {
  const p = porte.parent
  return ts.isTemplateSpan(p)
    || (ts.isCallExpression(p) && p.arguments.includes(porte as ts.Expression) && (
      (ts.isIdentifier(p.expression) && p.expression.text === 'String')
      || (ts.isPropertyAccessExpression(p.expression) && ts.isIdentifier(p.expression.expression)
        && ((p.expression.expression.text === 'console') || (p.expression.expression.text === 'JSON' && p.expression.name.text === 'stringify')))))
    || ((ts.isPropertyAssignment(p) && p.initializer === porte) || ts.isShorthandPropertyAssignment(p) || ts.isSpreadAssignment(p))
      && objetDUneReponse(p.parent)
}

/** Chaque emploi de `v` (hors de sa déclaration) qui fait sortir son texte entier : gabarit, String, JSON.stringify, console, réponse. */
function fouillerLesSortiesNues(v: string, declaration: ts.Node, dans: ts.Node, noter: (m: ts.Node) => void): void {
  const fouiller = (m: ts.Node): void => {
    if (ts.isIdentifier(m) && m.text === v && m !== declaration && sortNu(porteur(m))) noter(m)
    ts.forEachChild(m, fouiller)
  }
  fouiller(dans)
}

/** Le nœud qui porte la valeur, comme `porteur`, et de plus au-delà d'une branche d'un `? :` et d'un `||` (une valeur de repli). */
function porteurDeValeur(n: ts.Node): ts.Node {
  let courant = porteur(n)
  for (;;) {
    const p = courant.parent
    if (ts.isConditionalExpression(p) && (p.whenTrue === courant || p.whenFalse === courant)) courant = porteur(p)
    else if (ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.BarBarToken) courant = porteur(p)
    else return courant
  }
}

/** La portée où chercher les emplois d'une variable : le bloc (ou le fichier) qui porte sa déclaration. */
function porteeDe(n: ts.Node): ts.Node {
  let portee: ts.Node = n
  while (portee.parent && !ts.isBlock(portee) && !ts.isSourceFile(portee)) portee = portee.parent
  return portee
}

/** Vrai si la portée juge la FORME de `v` par une expression régulière (`/…/.test(v)`) : un filtre, celui de `citationDeLErreur`. */
function formeJugee(v: string, portee: ts.Node): boolean {
  let vu = false
  const fouiller = (m: ts.Node): void => {
    if (ts.isCallExpression(m) && ts.isPropertyAccessExpression(m.expression) && m.expression.name.text === 'test'
      && ts.isRegularExpressionLiteral(sansParentheses(m.expression.expression))
      && m.arguments.some((a) => ts.isIdentifier(sansParentheses(a)) && (sansParentheses(a) as ts.Identifier).text === v)) vu = true
    if (!vu) ts.forEachChild(m, fouiller)
  }
  fouiller(portee)
  return vu
}

/** Vrai si, entre l'accès `n` et `porte`, une branche « vrai » d'un `? :` est gardée par `/…/.test(<la même expression>)` : le
 *  filtre de forme écrit sur place (`/^[A-Za-z0-9_]{1,40}$/.test(e.code) ? e.code : "inconnu"`). */
function formeJugeeSurPlace(n: ts.Node, porte: ts.Node, sf: ts.SourceFile): boolean {
  const texte = n.getText(sf)
  let courant: ts.Node = n
  while (courant !== porte && courant.parent) {
    const p = courant.parent
    if (ts.isConditionalExpression(p) && p.whenTrue === courant) {
      let vu = false
      const fouiller = (m: ts.Node): void => {
        if (ts.isCallExpression(m) && ts.isPropertyAccessExpression(m.expression) && m.expression.name.text === 'test'
          && ts.isRegularExpressionLiteral(sansParentheses(m.expression.expression))
          && m.arguments.some((a) => sansParentheses(a).getText(sf) === texte)) vu = true
        if (!vu) ts.forEachChild(m, fouiller)
      }
      fouiller(p.condition)
      if (vu) return true
    }
    courant = p
  }
  return false
}

/** Vrai si `n` lit un champ REÇU qui n'est pas un message mais peut en porter un : le `code` d'une erreur (une phrase, une
 *  valeur, sous un intermédiaire), et l'`error`, le `msg` ou l'`error_description` du corps JSON d'une réponse reçue. */
function champRecu(n: ts.Node): boolean {
  const nom = ts.isPropertyAccessExpression(n) ? n.name.text
    : ts.isElementAccessExpression(n) && ts.isStringLiteralLike(n.argumentExpression) ? n.argumentExpression.text : null
  if (nom === null) return false
  if (nom === 'code') return true
  if (!['error', 'msg', 'error_description'].includes(nom)) return false
  let objet = sansParentheses((n as ts.PropertyAccessExpression | ts.ElementAccessExpression).expression)
  if (ts.isAwaitExpression(objet)) objet = sansParentheses(objet.expression)
  if (!ts.isCallExpression(objet) || !ts.isPropertyAccessExpression(objet.expression)) return false
  // `reponse.json()`, ou le corps lu sous une borne puis `JSON.parse(…)` (evaluer-extraction, relecture du 01/01/2027) : le même
  // champ reçu.
  const appel = objet.expression
  return (appel.name.text === 'json' && objet.arguments.length === 0)
    || (appel.name.text === 'parse' && ts.isIdentifier(appel.expression) && appel.expression.text === 'JSON' && objet.arguments.length === 1)
}

function releve(liste: readonly Source[]): { sorties: Sortie[]; lectures: number; exceptionsNues: Sortie[]; champsRecus: Sortie[] } {
  const sorties: Sortie[] = []
  const exceptionsNues: Sortie[] = []
  const champsRecus: Sortie[] = []
  let lectures = 0
  for (const { fonction, texte } of liste) {
    const sf = ts.createSourceFile(`${fonction}.ts`, texte, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
    const noter = (dans: Sortie[], n: ts.Node) => dans.push({
      fonction, ligne: sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1, instruction: instructionDe(n, sf),
    })
    const attrapees = new Set<string>()
    const visiter = (n: ts.Node): void => {
      const nom = ts.isPropertyAccessExpression(n) ? n.name.text
        : ts.isElementAccessExpression(n) && ts.isStringLiteralLike(n.argumentExpression) ? n.argumentExpression.text : null
      // Un accès dont l'objet est lui-même l'objet d'un `{ message }` destructuré ne passe pas ici ; une destructuration
      // `const { message } = erreur` est relevée plus bas.
      if (nom !== null && PROPRIETES.has(nom)) {
        if (lectureSeule(n)) lectures += 1
        else noter(sorties, n)
      }
      if (ts.isBindingElement(n) && ts.isObjectBindingPattern(n.parent)) {
        const cle = n.propertyName ?? n.name
        if (ts.isIdentifier(cle) && PROPRIETES.has(cle.text)) noter(sorties, n)
      }
      if (ts.isCatchClause(n) && n.variableDeclaration && ts.isIdentifier(n.variableDeclaration.name)) {
        const v = n.variableDeclaration.name.text
        attrapees.add(v)
        fouillerLesSortiesNues(v, n.variableDeclaration.name, n.block, (m) => noter(exceptionsNues, m))
      }
      // 3. L'erreur d'un résultat attendu (`const { error: x } = await …`, celle de la base, du stockage, de l'auth ou d'un
      //    prestataire) passée ENTIÈRE là où son texte sort : un gabarit (`${x}` — une AuthError, une StorageError sont des
      //    `Error`, leur texte porte le message), `String(x)`, `JSON.stringify(x)`, `console.*(…, x)`, ou une propriété de
      //    l'objet qu'une réponse sérialise (`json({ error: x })`, `json({ cause: x })`) — sans exception (relecture du 25/12/2026).
      if (ts.isBindingElement(n) && ts.isObjectBindingPattern(n.parent) && ts.isIdentifier(n.name)) {
        const cle = n.propertyName ?? n.name
        const declaration = n.parent.parent
        if (ts.isIdentifier(cle) && cle.text === 'error' && ts.isVariableDeclaration(declaration) && declaration.initializer
          && ts.isAwaitExpression(sansParentheses(declaration.initializer))) {
          let portee: ts.Node = declaration
          while (portee.parent && !ts.isBlock(portee) && !ts.isSourceFile(portee)) portee = portee.parent
          fouillerLesSortiesNues(n.name.text, n.name, portee, (m) => noter(exceptionsNues, m))
        }
      }
      // 4. Un champ REÇU qui n'est pas un message mais peut en porter un (relecture adverse du 25/12/2026 : le `code` d'une
      //    erreur cité sans filtre par `compteDeLaReservation` de send-email, le motif du corps d'une réponse recopié par
      //    `sonderCles` d'evaluer-extraction) : il sort tel quel — un gabarit, console, String, JSON.stringify, une réponse,
      //    au-delà d'un `? :` ou d'un `||` de repli —, ou rangé dans une variable qui sort telle quelle sans que sa portée en
      //    juge la FORME par une expression régulière (`/…/.test(v)`, le filtre de `citationDeLErreur`). Le `code` destructuré
      //    (`const { code } = erreur`) de même. Une faute, sauf exception nommée et comptée.
      const noterLeChamp = (porte: ts.Node, v: ts.Identifier | null, declaration: ts.Node | null) => {
        if (sortNu(porte)) { noter(champsRecus, n); return }
        if (v === null || declaration === null) return
        const portee = ts.isFunctionLike(declaration) || ts.isSourceFile(declaration) ? declaration : porteeDe(declaration)
        let sort = false
        fouillerLesSortiesNues(v.text, v, portee, () => { sort = true })
        if (sort && !formeJugee(v.text, portee)) noter(champsRecus, n)
      }
      if (champRecu(n) && !lectureSeule(n)) {
        const porte = porteurDeValeur(n)
        const p = porte.parent
        if (formeJugeeSurPlace(n, porte, sf)) { /* filtré sur place : il ne sort qu'avec la forme d'un mot fermé */ }
        else if (ts.isVariableDeclaration(p) && p.initializer === porte && ts.isIdentifier(p.name)) noterLeChamp(porte, p.name, p)
        else if (ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.EqualsToken && p.right === porte
          && ts.isIdentifier(p.left)) {
          // Une affectation (`let motif` déclarée plus haut, affectée dans un `try`) : ses emplois se cherchent dans toute la
          // fonction qui la porte.
          let fonctionDe: ts.Node = p
          while (fonctionDe.parent && !ts.isFunctionLike(fonctionDe) && !ts.isSourceFile(fonctionDe)) fonctionDe = fonctionDe.parent
          noterLeChamp(porte, p.left, fonctionDe)
        } else noterLeChamp(porte, null, null)
      }
      if (ts.isBindingElement(n) && ts.isObjectBindingPattern(n.parent) && ts.isIdentifier(n.name)
        && ts.isIdentifier(n.propertyName ?? n.name) && (n.propertyName ?? n.name as ts.Identifier).getText(sf) === 'code') {
        let sort = false
        const portee = porteeDe(n.parent.parent)
        fouillerLesSortiesNues(n.name.text, n.name, portee, () => { sort = true })
        if (sort && !formeJugee(n.name.text, portee)) noter(champsRecus, n)
      }
      ts.forEachChild(n, visiter)
    }
    visiter(sf)
  }
  return { sorties, lectures, exceptionsNues, champsRecus }
}

const NOS_MESSAGES = 'nos propres messages : l’erreur levée plus haut par la fonction elle-même (une `new Error` en français, la FORME des clés de Supabase), filtrée par son début avant de sortir ; toute autre erreur sort par son nom'

const EXCEPTIONS: readonly Exception[] = [
  // Ce que la fonction a écrit elle-même : une issue, un refus, une phrase de son bloc, sous un champ `message`.
  { fonction: 'plateforme-agreee', extrait: 'return echec(e.message, t.statut, e.acces)', nombre: 1, raison: '`erreurPlateforme` : une phrase de la fonction, qui ne cite de la plateforme que son code d’erreur et son statut HTTP' },
  { fonction: 'plateforme-agreee', extrait: 'error: e.message, acces_refuse: e.acces', nombre: 10, raison: '`erreurPlateforme` : une phrase de la fonction, qui ne cite de la plateforme que son code d’erreur et son statut HTTP' },
  { fonction: 'plateforme-agreee', extrait: 'error: erreur.message, acces_refuse: erreur.acces', nombre: 3, raison: '`erreurPlateforme` : une phrase de la fonction, qui ne cite de la plateforme que son code d’erreur et son statut HTTP' },
  { fonction: 'plateforme-agreee', extrait: 'message: suite.message', nombre: 2, raison: 'l’issue d’un suivi de transmission (`suiteDuSuivi`), une phrase de la fonction' },
  { fonction: 'plateforme-agreee', extrait: 'detailDeLAccuse(accuse.details)', nombre: 1, raison: 'le détail d’un accusé de la plateforme, lu par `detailDeLAccuse` en une forme fermée (codes et rubriques), jamais recopié' },
  { fonction: 'send-email', extrait: 'error: refus.message', nombre: 1, raison: 'le refus d’une relance, une phrase de la fonction (`{ statut, message }`)' },
  { fonction: 'send-email', extrait: 'error: lu.message', nombre: 1, raison: 'le refus d’une lecture du reste dû, une phrase de la fonction qui ne cite que le code de l’erreur' },
  { fonction: 'send-email', extrait: 'error: solde.message', nombre: 1, raison: 'le refus du solde d’une relance, une phrase de la fonction' },
  { fonction: 'banque-connexion', extrait: 'nom: texteCourt(compte.details) ?? texteCourt(compte.product)', nombre: 1, raison: 'le nom d’un compte que la banque rend (`details`, la donnée du compte), borné, jamais une erreur' },
  { fonction: 'banque-connexion', extrait: 'const texte = [d.message, d.detail]', nombre: 1, raison: '`messageDuPrestataire` : lu pour RECONNAÎTRE la période refusée (`/transactions? period/`), jamais rendu' },
  { fonction: 'agent-comptable', extrait: 'const messageLu = payload.message', nombre: 1, raison: 'la question de l’utilisateur (`message` du corps de la requête), pas une erreur' },
  // Nos propres messages, filtrés par leur début.
  { fonction: 'banque-connexion', extrait: 'const message = e instanceof Error ? e.message : ""', nombre: 1, raison: NOS_MESSAGES },
  { fonction: 'extract-piece', extrait: 'const message = err instanceof Error ? err.message : ""', nombre: 1, raison: NOS_MESSAGES },
  { fonction: 'taux-change-bce', extrait: 'const message = err instanceof Error ? err.message : ""', nombre: 1, raison: NOS_MESSAGES },
  { fonction: 'proposer-categorie', extrait: 'const message = err instanceof Error ? err.message : ""', nombre: 1, raison: NOS_MESSAGES },
  { fonction: 'evaluer-extraction', extrait: 'const message = err instanceof Error ? err.message : ""', nombre: 1, raison: NOS_MESSAGES },
  // Une destructuration qui lit le message pour le reconnaître, au mot près ou à son motif, puis plus rien.
  { fonction: 'plateforme-agreee', extrait: 'const { code, message } = (erreur !== null', nombre: 1, raison: 'le bloc copié refusDeLaReservation : la raison de la garde reconnue au mot près (refusDeLaReservationCopie.test.ts), jamais rendue' },
  { fonction: 'superpdp-emit', extrait: 'const { code, message } = (erreur !== null', nombre: 1, raison: 'le bloc copié refusDeLaReservation : la raison de la garde reconnue au mot près (refusDeLaReservationCopie.test.ts), jamais rendue' },
  { fonction: 'create-client-access', extrait: 'jourDuRefusDUnDossierConserve(membershipError.message)', nombre: 1, raison: 'la garde d’un dossier conservé reconnue à son motif entier (createClientAccessDossierConserve.test.ts) : le seul jour de la conservation en sort, la phrase recomposée par la fonction, jamais le message de la base' },
  { fonction: 'receive-email', extrait: 'const { code, message } = erreur as', nombre: 1, raison: 'le bloc copié empreinteUniqueAuDossier : le nom de la contrainte reconnu dans le message d’un 23505, jamais rendu' },
  // Le rapport du validateur de Super PDP : la seule raison du refus d'une facture non conforme.
  { fonction: 'superpdp-emit', extrait: 'const messagesBloquants = sousRapports', nombre: 1, raison: 'le rapport du validateur de Super PDP : les règles EN 16931 qu’une facture enfreint, la seule raison que le cabinet peut corriger ; nettoyées (caractères de contrôle), bornées à 300 caractères et à cinq, jamais au journal — à confirmer par le cabinet (le message d’un prestataire, à l’écran)' },
]

/** Les champs reçus (règle 4) qui sortent sans filtre de forme et qui le peuvent : chacun nommé, sa raison, son nombre. */
const CHAMPS_RECUS_ADMIS: readonly Exception[] = [
  { fonction: 'plateforme-agreee', extrait: "raison: lu.objet === 'statut' ? `Un statut ${lu.code}", nombre: 2, raison: 'le code d’un statut de cycle de vie (MDT-105) que `lireStatutRecu` a déjà jugé à trois chiffres, jamais le code d’une erreur' },
  { fonction: 'plateforme-agreee', extrait: 'raison: `Le statut ${lu.code} n’est pas', nombre: 1, raison: 'le code d’un statut de cycle de vie (MDT-105) que `lireStatutRecu` a déjà jugé à trois chiffres, jamais le code d’une erreur' },
]

/** Les raisons que lève la base et qu'une fonction reconnaît au mot près : la constante, et le fichier de l'export qui la lève. */
const RAISONS_RECONNUES: readonly { fonction: string; constante: string }[] = [
  { fonction: 'plateforme-agreee', constante: 'REFUS_DU_STATUT_HORS_DE_SA_FACTURE' },
  { fonction: 'create-client-access', constante: 'REFUS_ACCES_DOSSIER_DU_CABINET' },
  { fonction: 'create-client-access', constante: 'REFUS_D_UN_COMPTE_D_EQUIPE' },
]

function juger(sorties: readonly Sortie[], exceptions: readonly Exception[]): string[] {
  const fautes: string[] = []
  const comptes = new Map<Exception, number>(exceptions.map((e) => [e, 0]))
  for (const s of sorties) {
    const e = exceptions.find((x) => x.fonction === s.fonction && s.instruction.includes(x.extrait))
    if (e) comptes.set(e, (comptes.get(e) ?? 0) + 1)
    else fautes.push(`${s.fonction}:${s.ligne} — le message d’une erreur sort : ${s.instruction.slice(0, 160)}`)
  }
  for (const [e, n] of comptes) {
    if (n !== e.nombre) fautes.push(`${e.fonction} — exception « ${e.extrait} » : ${n} occurrence(s) au lieu de ${e.nombre}`)
  }
  return fautes
}

describe('le message d’une erreur reçue ne sort d’aucune Edge Function (règle du lot 4)', () => {
  const liste = sources()

  it('part de toutes les fonctions du dépôt', () => {
    expect(liste.length).toBeGreaterThanOrEqual(16)
  })

  it('aucune sortie hors des exceptions nommées et comptées, et aucune exception sans raison', () => {
    const { sorties } = releve(liste)
    expect(juger(sorties, EXCEPTIONS)).toEqual([])
    for (const e of EXCEPTIONS) expect(e.raison.length, e.extrait).toBeGreaterThan(20)
  })

  it('aucune exception attrapée passée telle quelle au journal, à un gabarit, à String ou à JSON.stringify', () => {
    const { exceptionsNues } = releve(liste)
    expect(exceptionsNues.map((s) => `${s.fonction}:${s.ligne} — ${s.instruction.slice(0, 160)}`)).toEqual([])
  })

  it('aucun code d’erreur ni motif reçu ne sort sans que sa forme soit jugée (la citation commune, ou un filtre de forme)', () => {
    const { champsRecus } = releve(liste)
    expect(juger(champsRecus, CHAMPS_RECUS_ADMIS)).toEqual([])
    for (const e of CHAMPS_RECUS_ADMIS) expect(e.raison.length, e.extrait).toBeGreaterThan(20)
  })

  // Les défauts plantés se jugent en quatre tests (25/12/2026) : réunis en un seul, ses relevés de la source dépassaient le délai
  // d'un test sur la machine de la mise en ligne, qui a échoué là-dessus. Chaque attente d'avant est gardée, aucune n'est retirée.
  const planter = (fonction: string, avant: string, apres: string) => liste.map((s) => {
    if (s.fonction !== fonction) return s
    expect(s.texte.split(avant).length - 1, `ancre introuvable ou ambiguë : ${avant}`).toBe(1)
    return { ...s, texte: s.texte.replace(avant, apres) }
  })

  it('n’est pas aveugle : il lit des reconnaissances admises, et voit chaque défaut planté', () => {
    const { lectures } = releve(liste)
    expect(lectures).toBeGreaterThanOrEqual(8)
    const plantes: [string, string, string][] = [
      ['superpdp-emit', '(${citationDeLErreur(factureError)})', '(${factureError.message})'],
      ['send-email', 'erreurCompte.raison : citationDeLErreur(erreurCompte)', 'erreurCompte.raison : erreurCompte.message'],
      ['agent-comptable', '${codeDuRefusDeLaTranche(error)}`', '${error.message}`'],
      ['plateforme-agreee', 'return { erreur: citationDeLErreur(error) }\n          if (!trouvee)', 'return { erreur: error.details }\n          if (!trouvee)'],
      ['create-cabinet', '(code ${codeDe(error)})`)', ': ${error["hint"]}`)'],
    ]
    for (const [fonction, avant, apres] of plantes) {
      const { sorties } = releve(planter(fonction, avant, apres).filter((x) => x.fonction === fonction))
      expect(juger(sorties, EXCEPTIONS).filter((f) => f.startsWith(`${fonction}:`)), `${fonction} : ${apres}`).toHaveLength(1)
    }
  })

  it('voit l’erreur d’un résultat attendu passée entière, plantée dans trois fonctions', () => {
    // L'erreur d'un résultat attendu passée entière (relecture du 25/12/2026) : sous JSON.stringify, en propriété d'une réponse,
    // dans un gabarit (une AuthError est une `Error` : son texte porte le message du service).
    const entieres: [string, string, string][] = [
      ['plateforme-agreee', "La facture n'a pas pu être lue (${citationDeLErreur(erreurFacture)}).` }, 503)", "La facture n'a pas pu être lue (${JSON.stringify(erreurFacture)}).` }, 503)"],
      ['superpdp-emit', "return json({ error: `La facture n'a pas pu être lue (${citationDeLErreur(factureError)}).` }, 503)", "return json({ error: `La facture n'a pas pu être lue.`, cause: factureError }, 503)"],
      ['create-cabinet', '(code ${codeDe(erreurRetrait)})`)', ': ${erreurRetrait}`)'],
    ]
    for (const [fonction, avant, apres] of entieres) {
      const { exceptionsNues } = releve(planter(fonction, avant, apres).filter((x) => x.fonction === fonction))
      expect(exceptionsNues.filter((s) => s.fonction === fonction), `${fonction} : ${apres}`).toHaveLength(1)
    }
  })

  it('voit un champ reçu cité sans filtre de forme, planté dans trois fonctions', () => {
    // Un champ reçu cité sans filtre de forme (relecture adverse du 25/12/2026) : le code rangé dans une variable puis cité
    // (send-email, la forme d'avant), cité en repli d'un `||` (extract-piece), le motif du corps d'une réponse affecté à une
    // variable déclarée plus haut (evaluer-extraction, la forme d'avant).
    const recus: [string, string, string][] = [
      ['send-email', 'const cite = citationDeLErreur(error)', 'const cite = typeof (error as { code?: unknown }).code === "string" ? (error as { code: string }).code : "sans code"'],
      ['extract-piece', 'compteur des lectures directes illisible (${citationDeLErreur(rendu.error)})', 'compteur des lectures directes illisible (${rendu.error.code || "sans code"})'],
      ['evaluer-extraction', 'const motif = JSON.parse(new TextDecoder().decode(octets))?.error\n', 'motifLecture = JSON.parse(new TextDecoder().decode(octets))?.error ?? "aucun motif"\n      const motif = motifLecture\n'],
    ]
    for (const [fonction, avant, apres] of recus) {
      const { champsRecus } = releve(planter(fonction, avant, apres).filter((x) => x.fonction === fonction))
      expect(juger(champsRecus, CHAMPS_RECUS_ADMIS).filter((f) => f.startsWith(`${fonction}:`)), `${fonction} : ${apres}`).toHaveLength(1)
    }
  })

  it('juge les formes une à une, sur des sources d’essai', () => {
    const champs = releve([{ fonction: 'essai', texte: [
      'const corps = await r.json(); log(`${(await r.json()).error}`); json({ error: (await r.json()).msg })',
      'const { code } = erreur; console.error(code)',
      'const c = /^[A-Z0-9]{5}$/.test(e.code) ? e.code : "x"; console.error(`${c}`)',
      'const d = e.code; if (/^[A-Z0-9]{5}$/.test(d)) console.error(d)',
      'if (e.code === "23505") f()',
    ].join('\n') }])
    expect(champs.champsRecus.map((c) => c.ligne)).toEqual([1, 1, 2])
    const entiere = releve([{ fonction: 'essai', texte: 'const { error } = await f()\nconst { data, error: e2 } = await g()\nconsole.error(error); return json({ error })\nh(e2); json({ ...e2 })\n' }])
    expect(entiere.exceptionsNues).toHaveLength(3)
    // Une destructuration du message, et une exception attrapée recopiée au journal.
    const avecDestructuration = releve([{ fonction: 'essai', texte: 'const { message } = erreur\nconsole.log(message)\n' }])
    expect(avecDestructuration.sorties).toHaveLength(1)
    const nues = releve([{ fonction: 'essai', texte: 'try { f() } catch (e) { console.error("x", e); return `${e}` + String(e) + JSON.stringify(e) }\n' }])
    expect(nues.exceptionsNues).toHaveLength(4)
    const lues = releve([{ fonction: 'essai', texte: 'if (e.message === A || /x/.test(e.message ?? "") || e.message.startsWith("B") || typeof e.message === "string") f()\n' }])
    expect(lues.sorties).toHaveLength(0)
    expect(lues.lectures).toBe(4)
  })

  it('chaque raison reconnue au mot près est levée telle quelle par la base, dans l’export', () => {
    const export_ = readdirSync(SCHEMA).filter((f) => f.endsWith('.sql')).map((f) => readFileSync(new URL(f, SCHEMA), 'utf8')).join('\n')
    for (const { fonction, constante } of RAISONS_RECONNUES) {
      const texte = liste.find((s) => s.fonction === fonction)?.texte ?? ''
      const m = texte.match(new RegExp(`const ${constante} =\\s*"([^"]+)"`))
      expect(m, `${fonction} : ${constante}`).not.toBeNull()
      const raison = (m as RegExpMatchArray)[1]
      expect(export_, `${fonction} : ${constante}`).toContain(`raise exception '${raison.replace(/'/g, "''")}'`)
      expect(texte, `${fonction} : ${constante} sert à reconnaître`).toMatch(new RegExp(`\\.message === ${constante}\\b`))
    }
  })
})
