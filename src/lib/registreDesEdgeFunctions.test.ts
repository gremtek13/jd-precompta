import ts from 'typescript'
import { readFileSync, readdirSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'

// LES EDGE FUNCTIONS VOUVOIENT LE CABINET (NEUF-Q4 (A), 04/12/2026) : le jumeau de registreDuCabinet.test.ts pour
// `supabase/functions/*/index.ts`, que celui-ci ne lit pas. Le relevé part de TOUTES les fonctions du dossier (un
// dossier sans `index.ts` est une faute) et lit, par l'analyseur de TypeScript, chaque chaîne et chaque gabarit — jamais
// un commentaire —, à la recherche d'un pronom de tutoiement (`tu`, `toi`, `ton`, `ta`, `tes`, `te`, `t’`, la détection
// de registreDuCabinet.test.ts) ou d'un impératif connu (« Réessaie », « Recharge la page », « Choisis », « Demande à »,
// « reformule une… », un verbe suivi de `-le`, `-la`, `-lui`, `-en`…, hors forme en `-ez` ou `-ons`). Chaque occurrence
// admise est une EXCEPTION nommée — la fonction, un extrait de la chaîne qui la porte, sa raison — avec le NOMBRE exact
// d'occurrences : une occurrence de plus ou de moins se voit, et une exception qui ne tutoie plus est une faute (elle se
// retire). Une exception « À CORRIGER » est un tutoiement qui atteint peut-être le cabinet et que ce test ne corrige
// pas : elle garde la suite verte jusqu'à la correction, qui retire alors la ligne.
//
// LIMITE ADMISE : la liste des impératifs est CONNUE, pas déduite — le scanner ne devine pas un verbe qu'il n'a pas vu
// (« conclus », « propose ») hors d'une forme suivie d'un pronom ; une phrase écrite en morceaux (`'t' + 'es'`) lui échappe.

const TUTOIEMENT = /(?<![\p{L}\p{N}_])(?:tu|toi|ton|ta|tes|te)(?![\p{L}\p{N}_])|(?<![\p{L}\p{N}_])t['’]/giu
const IMPERATIFS = new RegExp(
  '(?<![\\p{L}\\p{N}_])(?:réessaie|réessaye|essaie|recharge la|demande à|choisis|réduis|reformule (?:une|la|le)|saisis les|dépose le|relance «|' +
    'utilise (?:une|des)|indique (?:la|celui)|dis (?:à|si)|rends|corrige le|change son|ressaisis|patiente|attends|contacte|renseigne)(?![\\p{L}\\p{N}_])|' +
    '(?<![\\p{L}\\p{N}_])\\p{L}+(?<!ez)(?<!ons)-(?:le|la|les|lui|en|y|moi)(?![\\p{L}\\p{N}_])',
  'giu',
)

const MODELE = 'consigne au modèle (instruction, description d’outil), hors de l’affichage : le texte part au modèle et ne se lit nulle part'
const CLIENT = 'ne parle qu’au client « Ventes » (branche du plafond d’un accès client) : tutoiement conservé (NEUF-Q4 (A))'
const A_CORRIGER = 'À CORRIGER : refus que le cabinet lit, resté au tutoiement'
const A_CORRIGER_PARTAGE = 'À CORRIGER : refus rendu au cabinet comme au client « Ventes » (l’infinitif ou le vouvoiement conviennent aux deux)'
const A_CORRIGER_SUPER = 'À CORRIGER : refus rendu au super-administrateur de l’éditeur, hors du cabinet — à trancher par le cabinet'

interface Source { fonction: string; chemin: string; texte: string }
interface Trouvaille { fonction: string; ligne: number; texte: string; chaine: string }
interface Exception { fonction: string; extrait: string; nombre: number; raison: string }

function lire(sources: readonly Source[]): Trouvaille[] {
  const trouvees: Trouvaille[] = []
  for (const { fonction, chemin, texte } of sources) {
    const sf = ts.createSourceFile(chemin, texte, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
    const juger = (n: ts.Node, t: string) => {
      for (const motif of [TUTOIEMENT, IMPERATIFS]) {
        for (const m of t.matchAll(motif)) {
          trouvees.push({ fonction, ligne: sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1, texte: m[0], chaine: t })
        }
      }
    }
    const visiter = (n: ts.Node): void => {
      // Le texte d'un import est un chemin, jamais un affichage ; un commentaire n'est pas un nœud de l'arbre.
      if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
        if (!(ts.isImportDeclaration(n.parent) || ts.isExportDeclaration(n.parent))) juger(n, n.text)
      } else if (ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) juger(n, n.text)
      ts.forEachChild(n, visiter)
    }
    visiter(sf)
  }
  return trouvees
}

// Le jugement : chaque occurrence est rangée sous la PREMIÈRE exception de sa fonction dont l'extrait est dans sa chaîne ;
// le reste est une faute ; chaque exception garde son nombre exact.
function juger(trouvees: readonly Trouvaille[], exceptions: readonly Exception[]): string[] {
  const fautes: string[] = []
  const compte = new Map<Exception, number>()
  for (const t of trouvees) {
    const e = exceptions.find((x) => x.fonction === t.fonction && t.chaine.includes(x.extrait))
    if (e === undefined) fautes.push(`${t.fonction}:${t.ligne} « ${t.texte} » dans « ${t.chaine.replace(/\s+/g, ' ').slice(0, 70)} »`)
    else compte.set(e, (compte.get(e) ?? 0) + 1)
  }
  for (const e of exceptions) {
    const reel = compte.get(e) ?? 0
    if (reel === 0) fautes.push(`${e.fonction} « ${e.extrait} » : exception de ${e.nombre} qui ne tutoie plus — la retirer`)
    else if (reel !== e.nombre) fautes.push(`${e.fonction} « ${e.extrait} » : ${reel} occurrences, ${e.nombre} permises`)
  }
  return fautes
}

// Toutes les fonctions du dossier, sans liste tenue à la main.
function laSource(): Source[] {
  const racine = new URL('../../supabase/functions/', import.meta.url)
  const sources: Source[] = []
  for (const entree of readdirSync(racine, { withFileTypes: true })) {
    if (!entree.isDirectory()) continue
    const fichiers = readdirSync(new URL(`${entree.name}/`, racine)).filter((f) => /\.ts$/.test(f) && !/\.test\.ts$/.test(f))
    for (const f of fichiers) {
      sources.push({
        fonction: entree.name,
        chemin: `supabase/functions/${entree.name}/${f}`,
        texte: readFileSync(new URL(`${entree.name}/${f}`, racine), 'utf8'),
      })
    }
  }
  return sources
}

// Chaque exception : la fonction, un extrait de la chaîne, le nombre EXACT d'occurrences, sa raison.
const EXCEPTIONS: readonly Exception[] = [
  { fonction: 'agent-comptable', extrait: 'Repose-la, plus précise', nombre: 1, raison: A_CORRIGER },
  { fonction: 'agent-comptable', extrait: 'Recharge la page.', nombre: 2, raison: A_CORRIGER },
  { fonction: 'agent-comptable', extrait: 'lis-le avant de citer', nombre: 1, raison: MODELE },
  { fonction: 'agent-comptable', extrait: 'Liste les pièces (factures/reçus)', nombre: 1, raison: MODELE },
  { fonction: 'agent-comptable', extrait: 'dis à l\'utilisateur', nombre: 11, raison: MODELE },
  { fonction: 'agent-comptable', extrait: 'Tu es l\'assistant comptable interne', nombre: 1, raison: MODELE },
  { fonction: 'agent-comptable', extrait: 'précomptabilité — un brouillon à vérifier', nombre: 8, raison: MODELE },
  { fonction: 'agent-comptable', extrait: 'Un CRÉDIT du relevé (un mouvement qui entre en banque)', nombre: 1, raison: MODELE },
  { fonction: 'agent-comptable', extrait: 'saisis par l\'expert, ne te sont pas', nombre: 4, raison: MODELE },
  { fonction: 'agent-comptable', extrait: 'pour interpréter', nombre: 1, raison: MODELE },
  { fonction: 'banque-connexion', extrait: 'retire-la d\'abord', nombre: 1, raison: A_CORRIGER },
  { fonction: 'banque-connexion', extrait: 'choisis-en un autre', nombre: 1, raison: A_CORRIGER },
  { fonction: 'banque-connexion', extrait: 'recharge la page', nombre: 4, raison: A_CORRIGER },
  { fonction: 'banque-connexion', extrait: 'réessaie', nombre: 2, raison: A_CORRIGER },
  { fonction: 'banque-connexion', extrait: 'renouvelle-le', nombre: 2, raison: A_CORRIGER },
  { fonction: 'create-cabinet', extrait: 'utilise une autre adresse', nombre: 1, raison: A_CORRIGER_SUPER },
  { fonction: 'create-client-access', extrait: 'envoie-lui un lien', nombre: 1, raison: A_CORRIGER },
  { fonction: 'delete-cabinet', extrait: 'retire-les d\'abord', nombre: 1, raison: A_CORRIGER_SUPER },
  { fonction: 'evaluer-extraction', extrait: 'Cette pièce est une DÉPENSE', nombre: 1, raison: MODELE },
  { fonction: 'evaluer-extraction', extrait: 'Cette pièce est une RECETTE', nombre: 1, raison: MODELE },
  { fonction: 'evaluer-extraction', extrait: 'Tu classes une pièce', nombre: 1, raison: MODELE },
  { fonction: 'evaluer-extraction', extrait: 'Réponds uniquement par un objet JSON à deux clés', nombre: 3, raison: MODELE },
  { fonction: 'evaluer-extraction', extrait: 'Tu lis le texte OCR', nombre: 8, raison: MODELE },
  { fonction: 'extract-piece', extrait: 'Tu lis le texte OCR', nombre: 8, raison: MODELE },
  { fonction: 'extract-piece', extrait: 'relance « Relire les documents »', nombre: 3, raison: A_CORRIGER_PARTAGE },
  { fonction: 'plateforme-agreee', extrait: 'choisis-le dans l’onglet TVA', nombre: 4, raison: A_CORRIGER_PARTAGE },
  { fonction: 'plateforme-agreee', extrait: 'change son statut de TVA', nombre: 1, raison: A_CORRIGER_PARTAGE },
  { fonction: 'plateforme-agreee', extrait: 'Dis à qui la facture', nombre: 1, raison: A_CORRIGER_PARTAGE },
  { fonction: 'plateforme-agreee', extrait: 'Dis si la facture porte', nombre: 1, raison: A_CORRIGER_PARTAGE },
  { fonction: 'plateforme-agreee', extrait: 'indique celui du service', nombre: 1, raison: A_CORRIGER_PARTAGE },
  { fonction: 'plateforme-agreee', extrait: 'Indique la date d’échéance', nombre: 1, raison: A_CORRIGER_PARTAGE },
  { fonction: 'plateforme-agreee', extrait: 'recharge la page', nombre: 2, raison: A_CORRIGER },
  { fonction: 'proposer-categorie', extrait: 'Cette pièce est une DÉPENSE', nombre: 1, raison: MODELE },
  { fonction: 'proposer-categorie', extrait: 'Cette pièce est une RECETTE', nombre: 1, raison: MODELE },
  { fonction: 'proposer-categorie', extrait: 'Tu classes une pièce', nombre: 1, raison: MODELE },
  { fonction: 'proposer-categorie', extrait: 'Réponds uniquement par un objet JSON à deux clés', nombre: 3, raison: MODELE },
  { fonction: 'send-email', extrait: 'Réessaie dans un instant', nombre: 1, raison: A_CORRIGER_PARTAGE },
  { fonction: 'send-email', extrait: 'ton cabinet peut l\'envoyer', nombre: 1, raison: CLIENT },
  { fonction: 'superpdp-emit', extrait: 'choisis-le dans l’onglet TVA', nombre: 4, raison: A_CORRIGER_PARTAGE },
  { fonction: 'superpdp-emit', extrait: 'change son statut de TVA', nombre: 1, raison: A_CORRIGER_PARTAGE },
  { fonction: 'superpdp-emit', extrait: 'Dis à qui la facture', nombre: 1, raison: A_CORRIGER_PARTAGE },
  { fonction: 'superpdp-emit', extrait: 'Dis si la facture porte', nombre: 1, raison: A_CORRIGER_PARTAGE },
  { fonction: 'superpdp-emit', extrait: 'indique celui du service', nombre: 1, raison: A_CORRIGER_PARTAGE },
  { fonction: 'superpdp-emit', extrait: 'Indique la date d’échéance', nombre: 1, raison: A_CORRIGER_PARTAGE },
]

describe('les Edge Functions vouvoient le cabinet', () => {
  let sources: Source[] = []
  let trouvees: Trouvaille[] = []
  beforeAll(() => {
    sources = laSource()
    trouvees = lire(sources)
  }, 120_000)

  it('le relevé part de toutes les fonctions, et n’est pas aveugle (plancher)', () => {
    const fonctions = new Set(sources.map((s) => s.fonction))
    for (const f of readdirSync(new URL('../../supabase/functions/', import.meta.url), { withFileTypes: true })) {
      if (f.isDirectory()) expect(sources.some((s) => s.fonction === f.name && s.chemin.endsWith('/index.ts')), `${f.name} sans index.ts`).toBe(true)
    }
    expect(fonctions.size).toBeGreaterThanOrEqual(16)
    for (const f of ['agent-comptable', 'send-email', 'plateforme-agreee', 'extract-piece']) expect(fonctions.has(f), f).toBe(true)
    // Il VOIT bien les exceptions : le prompt de l’assistant, celui de la lecture, le client « Ventes » et les refus de la banque.
    expect(trouvees.some((t) => t.fonction === 'agent-comptable' && t.texte === 'Tu')).toBe(true)
    expect(trouvees.some((t) => t.fonction === 'extract-piece' && /^tu$/i.test(t.texte))).toBe(true)
    expect(trouvees.some((t) => t.fonction === 'send-email' && t.texte === 'ton')).toBe(true)
    expect(trouvees.some((t) => t.fonction === 'banque-connexion' && /recharge la/i.test(t.texte))).toBe(true)
    expect(trouvees.length).toBeGreaterThan(50)
  })

  it('aucun tutoiement hors des exceptions, et chaque exception garde son nombre exact', () => {
    expect(juger(trouvees, EXCEPTIONS)).toEqual([])
  })

  it('chaque exception nomme une fonction existante, un extrait présent dans une de ses chaînes, une raison connue', () => {
    const fonctions = new Set(sources.map((s) => s.fonction))
    for (const e of EXCEPTIONS) {
      expect(fonctions.has(e.fonction), e.fonction).toBe(true)
      expect(trouvees.some((t) => t.fonction === e.fonction && t.chaine.includes(e.extrait)), `${e.fonction} « ${e.extrait} »`).toBe(true)
      expect(e.nombre, e.extrait).toBeGreaterThan(0)
      expect([MODELE, CLIENT, A_CORRIGER, A_CORRIGER_PARTAGE, A_CORRIGER_SUPER], e.extrait).toContain(e.raison)
    }
    const doubles = EXCEPTIONS.map((e) => `${e.fonction}|${e.extrait}`)
    expect(new Set(doubles).size).toBe(doubles.length)
  })

  it('défaut planté : un tutoiement ou un impératif dans une chaîne ou un gabarit est vu ; un commentaire, un import et une forme vouvoyée non', () => {
    const planter = (texte: string) => lire([{ fonction: 'plantee', chemin: 'plantee/index.ts', texte }]).map((t) => t.texte)
    expect(planter('return json({ error: "Une erreur. Réessaie dans un instant." }, 500)')).toEqual(['Réessaie'])
    expect(planter('const m = `Retire-la d’abord, ${x} puis choisis-en un autre`')).toEqual(['Retire-la', 'choisis'])
    expect(planter('const m = "Demande à ton cabinet"')).toEqual(['ton', 'Demande à'])
    expect(planter('// Réessaie, tu verras\n/* ton cabinet */\nimport x from "./ta"\nconst a = 1')).toEqual([])
    expect(planter('const a = "Réessayez, retirez-la, choisissez-en un autre, ils reformulent, un compte, attendu, toit"')).toEqual([])
  })

  it('défaut planté : « Réessaie » hors exception est une faute ; un nombre qui bouge ou une exception qui ne tutoie plus aussi', () => {
    const source = 'const a = "Le refus. Réessaie dans un instant."\nconst b = "Un autre : choisis-en un, reformule une question."'
    const vues = lire([{ fonction: 'plantee', chemin: 'plantee/index.ts', texte: source }])
    expect(juger(vues, [])).toHaveLength(3)
    const refus: Exception = { fonction: 'plantee', extrait: 'Le refus', nombre: 1, raison: MODELE }
    const autre: Exception = { fonction: 'plantee', extrait: 'Un autre', nombre: 2, raison: MODELE }
    expect(juger(vues, [refus, autre])).toEqual([])
    expect(juger(vues, [{ ...refus, nombre: 2 }, autre])).toEqual(['plantee « Le refus » : 1 occurrences, 2 permises'])
    expect(juger(vues, [refus])).toHaveLength(2)
    expect(juger(vues, [refus, autre, { ...autre, extrait: 'jamais vu' }])).toEqual(['plantee « jamais vu » : exception de 2 qui ne tutoie plus — la retirer'])
    // L'exception d'une autre fonction ne couvre pas celle-ci.
    expect(juger(vues, [{ ...refus, fonction: 'autre' }, { ...autre, fonction: 'autre' }]).length).toBeGreaterThanOrEqual(3)
    // La même source, vouvoyée, est propre.
    const vouvoyee = source.replace('Réessaie', 'Réessayez').replace('choisis-en', 'choisissez-en').replace('reformule', 'reformulez')
    expect(juger(lire([{ fonction: 'plantee', chemin: 'plantee/index.ts', texte: vouvoyee }]), [])).toEqual([])
  })
})
