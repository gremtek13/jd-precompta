import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { describe, expect, it, vi } from 'vitest'

// QUI PEUT FAIRE LIRE UN DOCUMENT AU FRAIS DU CABINET ?
//
// `extract-piece` lit un fichier par Textract puis fait citer ses champs par un modèle : chaque appel
// est facturé sur le compte AWS du cabinet. Jusqu'au 25/09/2026 elle ne demandait qu'un jeton SIGNÉ
// (`verify_jwt`), et la clé publique de l'application en est un, servie à tout visiteur avec le code
// du site. N'importe qui pouvait donc lui faire lire des fichiers de 10 Mo en boucle. Ce n'était pas
// une fuite de données — la fonction ne lit ni n'écrit rien en base —, c'était une facture ouverte.
//
// Et une session VALIDE ne suffisait pas non plus : l'inscription publique est ouverte sur ce projet,
// donc la clé publique et une adresse jetable en donnent une. Il faut un compte RATTACHÉ — chef,
// membre d'équipe, client d'un dossier ou super-admin (`estRattache`).
//
// Quatre questions, et aucune ne suffit seule :
//   1. Le contrôle REFUSE-t-il ce qu'il doit refuser, et accepte-t-il ce qu'il doit accepter ? On
//      l'EXÉCUTE, extrait de la vraie source entre ses bornes et transpilé par le compilateur du
//      projet — l'idiome d'`extractPiecePagination`, appliqué à une barrière.
//   2. Le rattachement dit-il vrai, y compris quand une de ses lectures échoue ? Exécuté de même.
//   3. Tout cela est-il câblé AVANT toute dépense, sur les TROIS tables ? Un contrôle parfait posé
//      après la lecture Textract laisserait la facture entière passer, et une table oubliée
//      refuserait sa lecture à toute une famille d'utilisateurs — les clients, si c'est `memberships`.
//   4. Le seul appelant sans session, `receive-email`, parle-t-il encore la langue que le contrôle
//      attend ? S'il changeait de clé, ses pièces jointes arriveraient sans lecture, en silence — la
//      panne qui ressemble à un dossier calme.
//
// DEPUIS LE 30/09/2026 CETTE LANGUE A CHANGÉ : la clé secrète du projet n'est plus un jeton, elle
// voyage dans l'en-tête `apikey` et la fonction est en `verify_jwt = false`. Le contrôle est donc la
// seule barrière, et il compare lui-même la clé, à temps constant.
//
// DEPUIS LE 12/11/2026 LE BLOC A UNE COPIE (ligne 23.4) : `taux-change-bce`, qui ne contrôlait aucun appelant — la clé
// `anon` historique, que sa passerelle admet, suffisait à lui faire interroger la BCE et écrire à la clé secrète. Son
// bloc APPELANT porte son propre récit, puis le code d'extract-piece à l'octet près. Chaque garde ci-dessous se joue sur
// les DEUX copies (chacune exécutée contre ces attentes, jamais l'une contre l'autre seulement), et une comparaison dit
// qu'elles n'ont pas dérivé.

const SOURCE = readFileSync(
  new URL('../../supabase/functions/extract-piece/index.ts', import.meta.url), 'utf8')
const SOURCE_RECEPTION = readFileSync(
  new URL('../../supabase/functions/receive-email/index.ts', import.meta.url), 'utf8')
const SOURCE_TAUX = readFileSync(
  new URL('../../supabase/functions/taux-change-bce/index.ts', import.meta.url), 'utf8')

/** Les deux fonctions qui portent le bloc APPELANT, et ce que chacune dépense une fois l'appelant admis. */
const COPIES: [string, string][] = [['extract-piece', SOURCE], ['taux-change-bce', SOURCE_TAUX]]
const DEPENSES: Record<string, string[]> = {
  'extract-piece': ['corpsSousSaBorne(req', 'new TextractClient(', 'citerChamps('],
  'taux-change-bce': ['req.json()', 'fetch(', '.upsert('],
}

type SessionRattachee = (jeton: string) => Promise<boolean>
type Controle = (
  autorisation: string | null, apikey: string | null, cleSecrete: string, sessionRattachee: SessionRattachee,
) => Promise<boolean>
type Egalite = (a: string, b: string) => boolean
type Comptage = { count: number | null; error: { message: string; code?: string } | null }
type Rattachement = (comptes: Comptage[]) => boolean

function blocAppelant(source: string): string {
  const debut = source.indexOf('// ── DÉBUT APPELANT')
  const fin = source.indexOf('// ── FIN APPELANT')
  expect(debut, 'bornes du contrôle d’appelant introuvables — garde-fou à remettre à jour').toBeGreaterThan(-1)
  expect(fin).toBeGreaterThan(debut)
  const bloc = source.slice(debut, fin)
  expect(bloc, '`appelantAutorise` absente du bloc gardé').toContain('async function appelantAutorise(')
  expect(bloc, '`estRattache` absente du bloc gardé').toContain('function estRattache(')
  expect(bloc, '`egaliteConstante` absente du bloc gardé').toContain('function egaliteConstante(')
  return bloc
}

/** Le bloc SEUL, transpilé et exécuté : tout nom qu'il emprunterait au reste du fichier lèverait. */
function executer(bloc: string): { appelantAutorise: Controle; estRattache: Rattachement; egaliteConstante: Egalite } {
  const js = ts.transpileModule(bloc, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  return new Function(`${js}\nreturn { appelantAutorise, estRattache, egaliteConstante }`)()
}

/** Ce que les copies partagent : du contrôle à la borne de fin. Le récit qui précède est propre à chaque fonction. */
function codePartage(source: string): string {
  const bloc = blocAppelant(source)
  return bloc.slice(bloc.indexOf('async function appelantAutorise('))
}

const CLE_SECRETE = 'sb_secret_cle-du-projet'
const CLE_PUBLIQUE = 'sb_publishable_servie-avec-le-site'
const SESSION = 'jeton-d-une-session-ouverte'

/** Le service d'authentification simulé : il ne reconnaît qu'une session, et compte ses appels. */
function authentification() {
  return vi.fn(async (jeton: string) => jeton === SESSION)
}

describe.each(COPIES)('%s — qui passe le contrôle de l’appelant', (_slug, source) => {
  const { appelantAutorise } = executer(blocAppelant(source))

  it('refuse un appel sans en-tête ni clé, sans même interroger le service d’authentification', async () => {
    const auth = authentification()
    expect(await appelantAutorise(null, null, CLE_SECRETE, auth)).toBe(false)
    expect(auth).not.toHaveBeenCalled()
  })

  it('refuse un en-tête qui ne porte pas de jeton porteur', async () => {
    // La clé publishable dans `apikey` est ce que le navigateur envoie toujours : elle ne vaut rien seule.
    const auth = authentification()
    for (const entete of ['', 'Bearer', 'Bearer ', `Basic ${SESSION}`, SESSION]) {
      expect(await appelantAutorise(entete, CLE_PUBLIQUE, CLE_SECRETE, auth), `accepté : « ${entete} »`).toBe(false)
    }
    expect(auth).not.toHaveBeenCalled()
  })

  it('refuse la clé PUBLISHABLE présentée comme jeton : une clé n’est pas une session', async () => {
    const auth = authentification()
    expect(await appelantAutorise(`Bearer ${CLE_PUBLIQUE}`, CLE_PUBLIQUE, CLE_SECRETE, auth)).toBe(false)
    // Et la question a bien été posée au service d'authentification : c'est LUI qui dit non.
    expect(auth).toHaveBeenCalledWith(CLE_PUBLIQUE)
  })

  it('accepte une session que le service d’authentification reconnaît — le garde symétrique', async () => {
    // Sans lui, « on refuse l'inconnu » serait satisfait par un contrôle qui refuse tout le monde, et
    // chaque dépôt perdrait sa lecture. C'est l'appel du navigateur : sa session en porteur, la clé
    // publishable dans `apikey`.
    expect(await appelantAutorise(`Bearer ${SESSION}`, CLE_PUBLIQUE, CLE_SECRETE, authentification())).toBe(true)
  })

  it('accepte la clé secrète dans `apikey` (receive-email) sans interroger le service d’authentification', async () => {
    // La clé secrète n'a pas de session : le service d'authentification la refuserait.
    const auth = authentification()
    expect(await appelantAutorise(null, CLE_SECRETE, CLE_SECRETE, auth)).toBe(true)
    expect(auth).not.toHaveBeenCalled()
  })

  it('ne tient pas la clé secrète pour une clé quand elle arrive en porteur', async () => {
    // C'était la langue d'avant : la clé historique était un jeton. La nouvelle n'en est pas un, et ne
    // doit ouvrir qu'une porte. En porteur, elle n'est qu'un jeton de plus, que le service
    // d'authentification ne reconnaît pas.
    const auth = authentification()
    expect(await appelantAutorise(`Bearer ${CLE_SECRETE}`, null, CLE_SECRETE, auth)).toBe(false)
    expect(auth).toHaveBeenCalledWith(CLE_SECRETE)
  })

  it('refuse une clé secrète presque juste', async () => {
    const auth = authentification()
    for (const cle of [`${CLE_SECRETE.slice(0, -1)}x`, CLE_SECRETE.slice(0, -1), `${CLE_SECRETE} `, CLE_SECRETE.toUpperCase()]) {
      expect(await appelantAutorise(null, cle, CLE_SECRETE, auth), `accepté : « ${cle} »`).toBe(false)
    }
  })

  it('lit le schéma sans tenir compte de la casse, et tolère un blanc final', async () => {
    const auth = authentification()
    expect(await appelantAutorise(`bearer ${SESSION}`, null, CLE_SECRETE, auth)).toBe(true)
    expect(await appelantAutorise(`Bearer ${SESSION} `, null, CLE_SECRETE, auth)).toBe(true)
  })

  it('sans clé secrète connue, rien ne passe pour elle', async () => {
    // Une clé vide ne doit pas devenir une clé que tout le monde connaît : deux chaînes vides sont
    // égales, et c'est exactement le sens dangereux.
    const auth = authentification()
    expect(await appelantAutorise(null, '', '', auth)).toBe(false)
    expect(await appelantAutorise(null, CLE_SECRETE, '', auth)).toBe(false)
    expect(await appelantAutorise(null, '', CLE_SECRETE, auth)).toBe(false)
  })

  it('une vérification de session qui échoue fait échouer l’appel, jamais passer', async () => {
    // Le service d'authentification injoignable : la promesse rejette, le gestionnaire rend 500 par
    // son `catch`. Le sens dangereux serait de conclure « accepté » faute de réponse.
    const enPanne: SessionRattachee = async () => { throw new Error('service d’authentification injoignable') }
    await expect(appelantAutorise(`Bearer ${SESSION}`, null, CLE_SECRETE, enPanne)).rejects.toThrow('injoignable')
  })
})

describe.each(COPIES)('%s — la clé secrète se compare à temps constant', (_slug, source) => {
  const BLOC = blocAppelant(source)
  const { egaliteConstante } = executer(BLOC)

  it('rend l’égalité, octet par octet', () => {
    expect(egaliteConstante(CLE_SECRETE, CLE_SECRETE)).toBe(true)
    expect(egaliteConstante(CLE_SECRETE, `${CLE_SECRETE.slice(0, -1)}x`)).toBe(false)
    expect(egaliteConstante(CLE_SECRETE, `x${CLE_SECRETE.slice(1)}`)).toBe(false)
    expect(egaliteConstante(CLE_SECRETE, CLE_SECRETE.slice(0, -1))).toBe(false)
    expect(egaliteConstante('', CLE_SECRETE)).toBe(false)
    // Deux écritures du même mot à l'œil nu (« é » précomposé, puis « e » suivi de l'accent) sont deux
    // clés différentes : la comparaison porte sur les octets, jamais sur ce qu'on lit.
    expect(egaliteConstante('clé', 'cle\u0301')).toBe(false)
    expect(egaliteConstante('clé', 'clé')).toBe(true)
  })

  it('ne s’arrête pas à la première différence', () => {
    // Une boucle qui sortirait au premier octet faux rendrait la même réponse — seul son TEMPS dirait
    // combien de caractères d'une clé devinée sont justes, et aucun test d'égalité ne le verrait. Un
    // `a === b` posé en tête ferait de même : juste dans sa réponse, bavard dans son temps. La fonction
    // est donc gardée ENTIÈRE, au caractère près — un raccourci ajouté n'importe où la fait tomber.
    const debut = BLOC.indexOf('function egaliteConstante(')
    const fonction = BLOC.slice(debut, BLOC.indexOf('\n}\n', debut) + 2)
    expect(fonction).toBe([
      'function egaliteConstante(a: string, b: string): boolean {',
      '  const x = new TextEncoder().encode(a)',
      '  const y = new TextEncoder().encode(b)',
      '  if (x.length !== y.length) return false',
      '  let difference = 0',
      '  for (let i = 0; i < x.length; i++) difference |= x[i] ^ y[i]',
      '  return difference === 0',
      '}',
    ].join('\n'))
  })
})

/** Le résultat d'un comptage `head: true`, tel que le client Supabase le rend. */
const lu = (count: number): Comptage => ({ count, error: null })
const refuse = (message = 'lecture refusée', code?: string): Comptage => ({ count: null, error: { message, ...(code ? { code } : {}) } })

describe.each(COPIES)('%s — une session ne suffit pas, il faut un compte RATTACHÉ', (_slug, source) => {
  const { estRattache } = executer(blocAppelant(source))

  it('refuse un compte rattaché à rien : c’est ce que donne l’inscription publique', () => {
    expect(estRattache([lu(0), lu(0), lu(0)])).toBe(false)
  })

  it('accepte chacun des trois rattachements, seul — le garde symétrique', () => {
    // Un chef ou un membre d'équipe (cabinet_admins), un client (memberships), un super-admin. Oublier
    // l'un des trois retirerait la lecture automatique à toute une famille d'utilisateurs, et sans ce
    // cas « on refuse l'inconnu » serait satisfait par un contrôle qui refuse tout le monde.
    expect(estRattache([lu(1), lu(0), lu(0)])).toBe(true)
    expect(estRattache([lu(0), lu(1), lu(0)])).toBe(true)
    expect(estRattache([lu(0), lu(0), lu(1)])).toBe(true)
  })

  it('un compte sans nombre annoncé ne vaut pas rattachement', () => {
    expect(estRattache([{ count: null, error: null }, lu(0), lu(0)])).toBe(false)
  })

  it('sans rattachement lu, une lecture en échec LÈVE au lieu de refuser en silence', () => {
    // Refuser ici rendrait 401 — « connectez-vous » à quelqu'un qui l'est, sur une panne de la base.
    expect(() => estRattache([lu(0), refuse('délai dépassé', '57014'), lu(0)])).toThrow(/invérifiable/)
    expect(() => estRattache([refuse(), refuse(), refuse()])).toThrow(/invérifiable/)
  })

  it('le refus dit le code de la base, jamais son message (anglais, il partait à l’écran) — relecture du 12/12/2026', () => {
    const leve = (comptes: Comptage[]) => { try { estRattache(comptes); return '' } catch (e) { return (e as Error).message } }
    expect(leve([lu(0), refuse('canceling statement due to statement timeout', '57014'), lu(0)]))
      .toBe("Rattachement de l'appelant invérifiable (code 57014).")
    // Un code qui n'en a pas la forme ne passe pas plus que le message.
    expect(leve([refuse('permission denied', 'refus « Dupont »'), lu(0), lu(0)])).toBe("Rattachement de l'appelant invérifiable (code inconnu).")
    expect(leve([refuse('permission denied'), lu(0), lu(0)])).toBe("Rattachement de l'appelant invérifiable (code inconnu).")
  })

  it('un rattachement lu suffit, même quand une autre lecture a échoué', () => {
    // Un chef ne doit pas perdre sa lecture parce que `super_admins` n'a pas répondu : on SAIT déjà.
    expect(estRattache([lu(1), refuse(), refuse()])).toBe(true)
  })
})

describe.each(COPIES)('%s — le contrôle est câblé AVANT toute dépense', (slug, source) => {
  const gestionnaire = source.slice(source.indexOf('Deno.serve('))
  // Ce que le gestionnaire passe au contrôle : entre l'appel et le refus en 401.
  const rappel = gestionnaire.slice(gestionnaire.indexOf('appelantAutorise('), gestionnaire.indexOf('if (!autorise)'))

  it('le gestionnaire appelle le contrôle et refuse en 401', () => {
    expect(gestionnaire).toMatch(/const autorise = await appelantAutorise\(/)
    expect(gestionnaire).toMatch(/if \(!autorise\) \{\s*return json\(\{[^}]*\}, 401\)/)
  })

  it('avant de lire le corps, avant toute dépense (extract-piece : Textract, le modèle ; taux-change-bce : la BCE, l’écriture)', () => {
    const controle = gestionnaire.indexOf('appelantAutorise(')
    expect(controle).toBeGreaterThan(-1)
    for (const depense of DEPENSES[slug]) {
      const position = gestionnaire.indexOf(depense)
      expect(position, `${depense} introuvable dans le gestionnaire — garde-fou à remettre à jour`).toBeGreaterThan(-1)
      expect(controle, `${depense} précède le contrôle d’appelant`).toBeLessThan(position)
    }
  })

  it('la session se vérifie auprès du service d’authentification, et les clés viennent de l’environnement', () => {
    // Pas de lecture des revendications du jeton : elles ne valent que ce que vaut `verify_jwt`, et la
    // passerelle ne vérifie plus rien pour cette fonction.
    expect(rappel).toMatch(/\.auth\.getUser\(jeton\)/)
    expect(rappel).toMatch(/if \(error \|\| !data\.user\) return false/)
    expect(rappel).toMatch(/const verificateur = createClient\(url, cleSupabase\("SUPABASE_PUBLISHABLE_KEYS", Deno\.env\.get\("SUPABASE_PUBLISHABLE_KEYS"\)\)\)/)
    expect(gestionnaire).toMatch(/const cleSecrete = cleSupabase\("SUPABASE_SECRET_KEYS", Deno\.env\.get\("SUPABASE_SECRET_KEYS"\)\)\n\s*const autorise = await appelantAutorise\(/)
  })

  it('passe au contrôle l’en-tête `Authorization`, l’en-tête `apikey` et la clé secrète, dans cet ordre', () => {
    // Deux en-têtes inversés passeraient la compilation — ce sont deux chaînes — et feraient comparer
    // le jeton de session à la clé secrète : chaque dépôt perdrait sa lecture, et receive-email aussi.
    expect(gestionnaire).toMatch(/appelantAutorise\(\s*req\.headers\.get\("Authorization"\),\s*req\.headers\.get\("apikey"\),\s*cleSecrete,/)
  })

  it('le rattachement se lit sur les TROIS tables, à la clé secrète, et décide seul de la réponse', () => {
    expect(rappel).toMatch(/const admin = createClient\(url, cleSecrete\)/)
    for (const table of ['cabinet_admins', 'memberships', 'super_admins']) {
      expect(rappel, `${table} n’est plus lue`).toMatch(new RegExp(
        String.raw`admin\.from\("${table}"\)\.select\("user_id", \{ count: "exact", head: true \}\)\.eq\("user_id", id\)`))
    }
    expect(rappel).toMatch(/const \[chefs, clients, superAdmins\] = await Promise\.all\(\[/)
    expect(rappel).toMatch(/return estRattache\(\[chefs, clients, superAdmins\]\)/)
    // Une seule sortie positive : celle du rattachement. Un `return true` ailleurs dans le rappel
    // ferait passer toute session, et c'est exactement le trou refermé ici.
    expect(rappel.match(/\breturn\b/g)).toHaveLength(2)
  })
})

describe('taux-change-bce — le code du contrôle d’extract-piece, recopié à l’octet près', () => {
  it('du contrôle à la borne de fin, les deux blocs sont le même texte ; seul le récit qui les ouvre diffère', () => {
    expect(codePartage(SOURCE_TAUX)).toBe(codePartage(SOURCE))
    expect(blocAppelant(SOURCE_TAUX)).not.toBe(blocAppelant(SOURCE))
  })

  it('la comparaison voit un défaut planté dans la copie — elle n’est pas aveugle', () => {
    const plante = SOURCE_TAUX.replace('  if (!jeton) return false\n', '  if (!jeton) return true\n')
    expect(plante).not.toBe(SOURCE_TAUX)
    expect(codePartage(plante)).not.toBe(codePartage(SOURCE))
  })

  it('la passerelle reste à `verify_jwt = true` : le contrôle s’ajoute à elle, il ne la remplace pas', () => {
    // Aucun appelant sans session ici (receive-email n'appelle qu'extract-piece) : rien ne justifierait de la lever.
    const config = readFileSync(new URL('../../supabase/config.toml', import.meta.url), 'utf8')
    expect(config).toMatch(/^\[functions\.taux-change-bce\]\nverify_jwt = true$/m)
  })
})

describe('receive-email — le seul appelant sans session', () => {
  const appel = SOURCE_RECEPTION.slice(SOURCE_RECEPTION.indexOf('async function classifierEtExtraire('))

  it('appelle avec la clé secrète dans `apikey`, et rien en `Authorization`', () => {
    // La plateforme refuse une clé de cette forme en porteur (« Invalid JWT »), et le contrôle ne la
    // reconnaît que dans `apikey`.
    expect(appel).toMatch(/fetch\(`\$\{supabaseUrl\}\/functions\/v1\/extract-piece`, \{\s*method: "POST",\s*headers: enTetesDeLaLecture\(cleSecrete, dossierId\),\s*body: bytes,/)
    // Ses en-têtes (le bloc LES PAGES LUES À LA RÉCEPTION, EXTRACT-PAGES-Q1) : la clé en `apikey` sous les deux états de la
    // constante, le dossier en plus une fois levée, et rien en porteur.
    const entetes = SOURCE_RECEPTION.slice(SOURCE_RECEPTION.indexOf('function enTetesDeLaLecture('),
      SOURCE_RECEPTION.indexOf('// ── FIN DES PAGES LUES À LA RÉCEPTION ──'))
    expect(entetes).toMatch(/\? \{ apikey: cleSecrete, \[EN_TETE_DU_DOSSIER_DE_LA_RECEPTION\]: dossierId \}\n\s*: \{ apikey: cleSecrete \}\n/)
    expect(entetes).not.toMatch(/authorization|bearer/i)
    expect(SOURCE_RECEPTION).toMatch(/const cleSecrete = cleSupabase\("SUPABASE_SECRET_KEYS", Deno\.env\.get\("SUPABASE_SECRET_KEYS"\)\)/)
    expect(SOURCE_RECEPTION).toMatch(/classifierEtExtraire\(bytes, supabaseUrl, cleSecrete, echeanceDesLecturesMs - Date\.now\(\), dossier\.id\)/)
  })

  it('journalise un refus au lieu de déposer la pièce jointe sans rien dire', () => {
    // Un changement de contrat entre les deux fonctions — celui-ci en est un — rendrait chaque pièce
    // jointe sans lecture ; le journal est le seul endroit où cela se verrait.
    // Seuls les refus CODÉS d'un bordereau (422, `bordereau` : BOR6, troisième partie) et d'un numéro de sécurité sociale lu (422,
    // `numero_de_securite_sociale` : PATIENT-DOC-Q1 (A)) passent avant, et ils ne sont pas une lecture ratée ; une panne passagère
    // (RECEP-PASSAGER-Q1 (A)) se journalise aussi, sous sa phrase, avant de rendre la pièce jointe au rejeu.
    expect(appel).toMatch(
      /if \(!res\.ok\) \{\s*if \(res\.status === 422\) \{[\s\S]*?return \{ etat: "bordereau" \}\s*if \(code === "numero_de_securite_sociale"\) return \{ etat: "numero_de_securite_sociale" \}\s*\}[\s\S]*?\}\s*console\.error\(`\[receive-email\] extract-piece a répondu \$\{res\.status\} : pièce jointe déposée sans lecture`\)/)
    expect([...appel.matchAll(/console\.error\(`\[receive-email\] extract-piece a répondu \$\{res\.status\}, une panne passagère/g)].length).toBe(2)
  })
})
