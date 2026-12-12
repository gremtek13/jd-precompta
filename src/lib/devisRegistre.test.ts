import ts from 'typescript'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// LES MESSAGES PARTAGÉS DES DEVIS ET DE L'ACOMPTE NE TUTOIENT PAS LE CABINET (NEUF4-Q1 (A) : le cabinet se vouvoie, le client se
// tutoie). Les modules ci-dessous servent les deux espaces : leurs textes partent tels quels au cabinet (`pourLEspace` ne réécrit
// que pour le client). registreDuCabinet.test.ts lit les pronoms, pas les IMPÉRATIFS (« relis la liste », « Rouvre cette
// fenêtre », « Recharge la page ») : ce garde les lit, en tête de proposition (début du texte, après une ponctuation ou après
// « ou », « puis »), là où un verbe à la deuxième personne commande. Un module partagé écrit neutre (« la liste est à relire »)
// ou vouvoie, et une réécriture le tutoie pour le client (lib/espaceVentes.ts).

const MODULES = [
  'articlesEcriture.ts', 'contactsEcriture.ts', 'caisseDesEncaissements.ts',
  'devis.ts', 'devisEcriture.ts', 'devisEnvoi.ts', 'devisLecture.ts', 'acompteDevis.ts', 'acomptesDuDevis.ts',
  'acomptesDuDevisLecture.ts', 'acompteDeLaFactureVue.ts', 'acompteDeLaFactureLecture.ts', 'acomptesDesFactures.ts',
  'acomptesDesFacturesLecture.ts',
  // Les mentions du client, que le devis juge par `refusDesMentions`, et l'avoir dont `acomptesDesFactures.ts` recopie le refus.
  'mentionsFacture.ts', 'factures.ts',
] as const

// Des verbes à l'impératif de la deuxième personne du singulier, la liste fermée de ce qu'un message d'écran commande.
const VERBES = [
  'relis', 'lis', 'rouvre', 'ouvre', 'ferme', 'recharge', 'réessaie', 'vérifie', 'choisis', 'saisis', 'ajoute', 'corrige',
  'supprime', 'valide', 'demande', 'tire', 'attends', 'reprends', 'complète', 'renseigne', 'retire', 'relance', 'recommence',
  'indique', 'précise', 'coche', 'décoche', 'envoie', 'rattache', 'clique', 'reviens', 'fais', 'va',
]
const IMPERATIF = new RegExp(
  `(?:^\\s*|[.:;!?—]\\s*|\\b(?:ou|puis)\\s+)(${VERBES.join('|')})(?![\\p{L}\\p{N}_])`, 'giu',
)

interface Trouvaille { fichier: string; ligne: number; verbe: string }

function imperatifs(fichier: string, texte: string): Trouvaille[] {
  const sf = ts.createSourceFile(fichier, texte, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const trouvees: Trouvaille[] = []
  const juger = (n: ts.Node, t: string) => {
    for (const m of t.matchAll(IMPERATIF)) {
      trouvees.push({ fichier, ligne: sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1, verbe: m[1] })
    }
  }
  const visiter = (n: ts.Node): void => {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
      if (!(ts.isImportDeclaration(n.parent) || ts.isExportDeclaration(n.parent))) juger(n, n.text)
    } else if (ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) juger(n, n.text)
    ts.forEachChild(n, visiter)
  }
  visiter(sf)
  return trouvees
}

const lire = (fichier: string) => readFileSync(new URL(`./${fichier}`, import.meta.url), 'utf8')

describe('les messages partagés des devis et de l’acompte ne tutoient pas le cabinet', () => {
  it('aucun impératif à la deuxième personne du singulier dans les textes des modules', () => {
    const trouvees = MODULES.flatMap((f) => imperatifs(f, lire(f)))
    expect(trouvees).toEqual([])
  })

  it('le garde voit un impératif planté, en tête comme après « : » ou « ou », et laisse la troisième personne', () => {
    const plante = [
      "const a = 'La base n’a pas rendu le devis : relis la liste avant de recommencer.'",
      'const b = `${x} Rouvre cette fenêtre.`',
      "const c = 'Recharge la page.'",
      "const d = 'Le cabinet doit le préciser, ou corrige le taux.'",
      // La troisième personne et l'infinitif ne commandent pas.
      "const e = 'Un avoir corrige une facture validée ; le cabinet la renseigne ; la liste est à relire.'",
      "import x from './relis'",
    ].join('\n')
    expect(imperatifs('plante.ts', plante).map((t) => t.verbe)).toEqual(['relis', 'Rouvre', 'Recharge', 'corrige'])
  })

  it('le garde lit chacun des modules (plancher : il n’est pas aveugle)', () => {
    for (const f of MODULES) expect(lire(f).length, f).toBeGreaterThan(500)
  })
})
