import { existsSync, readdirSync, readFileSync } from 'node:fs'
import ts from 'typescript'
import { beforeAll, describe, expect, it } from 'vitest'
import { diagnosticsSepares, executerModule } from '../test/compilationSeparee'
import { CAS_DE_REFUS, donnees, EXEMPLES } from '../test/facturesCii'
import * as cii from './factureCii'
import type { DossierCii, FactureCii, FactureEnBase, LigneCii } from './factureCii'
import { ACOMPTES_PREVUS } from './devis'
import * as montants from './montantsFacture'
import * as statut from './statutTva'
import * as emetteur from './nomDeLEmetteur'
import * as remise from './remiseParLigne'
import { REMISES_DES_LIGNES_PREVUES } from './remiseParLigne'
import { FACTURE_DEJA_PAYEE_PREVUE } from './factureDejaPayee'
import type { ArticleExoneration, FactureEmise, FactureLigne, StatutTva } from './types'

// LES FONCTIONS QUI TRANSMETTENT UNE FACTURE (superpdp-emit, plateforme-agreee) RECOPIENT TROIS BLOCS DE
// src/lib : le calcul des montants d'une ligne, le statut de TVA et le générateur de la facture électronique.
// Elles sont auto-portées, et ce qu'elles transmettent doit être le fichier que factureCii.test.ts a fait juger
// par le validateur officiel de la norme. Celle qui envoie une facture par e-mail (send-email) recopie le premier
// seulement, depuis la correction de la facture (31/10/2026) : le HT d'une ligne que l'e-mail détaille est celui de la
// facture, au centime près. Ce garde pose quatre questions, et aucune ne suffit seule :
//
//   1. Chaque copie est-elle AU CARACTÈRE PRÈS le bloc de src/lib, et les trois types que les blocs nomment
//      (StatutTva, ArticleExoneration, NatureOperation) sont-ils déclarés comme types.ts les déclare ?
//   2. Les blocs se suffisent-ils à eux-mêmes ? On les compile seuls, puis on les EXÉCUTE seuls, dans l'ordre
//      de chaque fonction, contre les modules de src/lib — une référence extérieure aux copies.
//   3. La fonction s'en SERT-elle ? Un générateur parfait que le gestionnaire n'appelle plus garde du code mort.
//   4. Le garde mord-il ? Des défauts PLANTÉS dans une source synthétique doivent le faire tomber.

type Nom = 'montantsFacture' | 'remiseParLigne' | 'statutTva' | 'nomDeLEmetteur' | 'factureCii'
interface Bloc {
  nom: Nom
  source: string
  // Ce qui trahit une copie, bornes ou pas : une copie écrite sans ses bornes tombe sur « bornes introuvables »
  // au lieu de passer inaperçue.
  pieces: RegExp
  // Les types que le bloc nomme sans les déclarer.
  types: string[]
}

const lib = (fichier: string) => readFileSync(new URL(fichier, import.meta.url), 'utf8')
const BLOCS: Bloc[] = [
  { nom: 'montantsFacture', source: lib('./montantsFacture.ts'), pieces: /\bcalculerLigne\b/, types: [] },
  // Le net d'une ligne remisée et sa TVA (RL4) : le générateur les prend là, jamais ailleurs ; il appelle `calculerLigne`.
  { nom: 'remiseParLigne', source: lib('./remiseParLigne.ts'), pieces: /\bcentimesDeLaLigneRemisee\b/, types: [] },
  {
    nom: 'statutTva', source: lib('./statutTva.ts'),
    pieces: /\b(?:exonerationDe|motifExoneration|refusTauxPositif|EXONERATIONS|VATEX_FRANCHISE)\b/,
    types: ['StatutTva', 'ArticleExoneration'],
  },
  // Le nom que la facture imprime pour son émetteur (FACT-Q5 (A), 27/11/2026) : le générateur nomme le vendeur (BT-27) par
  // lui ; send-email le porte aussi depuis FACT-Q2, sans le générateur.
  { nom: 'nomDeLEmetteur', source: lib('./nomDeLEmetteur.ts'), pieces: /\bnomDeLEmetteur\b/, types: [] },
  {
    nom: 'factureCii', source: lib('./factureCii.ts'), pieces: /\b(?:factureCii|refusEmission|montantsDuDocument)\b/,
    types: ['StatutTva', 'ArticleExoneration', 'NatureOperation'],
  },
]
const TYPES = lib('./types.ts')

const debut = (nom: Nom) => `// ── DÉBUT COPIE ${nom} ─`
const fin = (nom: Nom) => `// ── FIN COPIE ${nom} ─`

function blocDe(source: string, nom: Nom, ou: string): string {
  const d = source.indexOf(debut(nom))
  const f = source.indexOf(fin(nom))
  expect(d, `bornes du bloc ${nom} introuvables dans ${ou}`).toBeGreaterThan(-1)
  expect(source.indexOf(debut(nom), d + 1), `le bloc ${nom} est présent deux fois dans ${ou}`).toBe(-1)
  expect(f, `le bloc ${nom} n'est pas refermé dans ${ou}`).toBeGreaterThan(d)
  return source.slice(d, source.indexOf('\n', f) + 1)
}

const ORIGINE: Record<Nom, string> = Object.fromEntries(BLOCS.map((b) => [b.nom, blocDe(b.source, b.nom, `${b.nom}.ts`)])) as Record<Nom, string>

function membreDroit(source: string, type: string): string | null {
  return new RegExp(`^(?:export )?type ${type} = (.+)$`, 'm').exec(source)?.[1].trim() ?? null
}

// Les pièces d'un bloc se cherchent hors des AUTRES blocs recopiés tels quels : le bloc remiseParLigne nomme « factureCii.ts »
// dans son commentaire, et send-email, qui le porte (RL5 bis), ne porte pas le générateur pour autant.
const porte = (source: string, b: Bloc) => source.includes(debut(b.nom))
  || b.pieces.test(BLOCS.filter((x) => x.nom !== b.nom).reduce((s, x) => s.replace(ORIGINE[x.nom], ''), source))

/** Les blocs d'une source, dans l'ordre du fichier, après avoir vérifié l'identité, la dépendance et les types. */
function controler(source: string, ou: string): string[] {
  const portes = BLOCS.filter((b) => porte(source, b))
  if (portes.some((b) => b.nom === 'remiseParLigne')) expect(portes.map((b) => b.nom), `${ou} : la remise sans le bloc montantsFacture`).toContain('montantsFacture')
  if (portes.some((b) => b.nom === 'factureCii')) {
    for (const n of ['montantsFacture', 'remiseParLigne', 'statutTva', 'nomDeLEmetteur']) expect(portes.map((b) => b.nom), `${ou} : le générateur sans le bloc ${n}`).toContain(n)
  }
  const blocs = portes
    .map((b) => {
      const copie = blocDe(source, b.nom, ou)
      expect(copie, `${ou} : le bloc ${b.nom} diffère de src/lib`).toBe(ORIGINE[b.nom])
      return { position: source.indexOf(copie), texte: copie }
    })
    .sort((x, y) => x.position - y.position)
  const horsBlocs = blocs.reduce((s, x) => s.replace(x.texte, ''), source)
  for (const t of new Set(portes.flatMap((b) => b.types))) {
    expect(membreDroit(horsBlocs, t), `${ou} : le type ${t}, déclaré hors des blocs comme types.ts le déclare`).toBe(membreDroit(TYPES, t))
  }
  return blocs.map((x) => x.texte)
}

/** Le code hors des blocs : c'est là que le gestionnaire se sert du générateur. */
function horsDesBlocs(source: string, blocs: string[]): string {
  return blocs.reduce((s, b) => s.replace(b, ''), source)
}

type Execute = typeof montants & typeof remise & typeof statut & typeof emetteur & typeof cii
/** Un exemple coché « déjà payée » (MANQ2-Q1 (A)), le reste inchangé. */
const dejaPayee = (d: (typeof EXEMPLES)[number]['donnees']) => ({ ...d, facture: { ...d.facture, deja_payee: true } })
const ORIGINAUX = { ...montants, ...remise, ...statut, ...emetteur, ...cii } as Execute

/** Les blocs SEULS, transpilés et exécutés : tout nom qu'ils emprunteraient au reste d'un fichier lèverait. */
function executer(blocs: string[]): Execute {
  return executerModule<Execute>(blocs.join('\n'))
}

/**
 * Les diagnostics de chaque compilation des blocs seuls : un nom emprunté hors d'eux s'y voit, même jamais exécuté. Un
 * seul programme pour toutes (`compilationSeparee.ts`), bâti dans le `beforeAll` qui suit.
 */
function diagnostics<Cle extends string>(codes: Record<Cle, string>): Record<Cle, string[]> {
  return diagnosticsSepares(codes, {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, strict: true, noEmit: true,
    lib: ['lib.es2022.d.ts'], types: [],
  })
}

const DECLARATIONS = ['StatutTva', 'ArticleExoneration', 'NatureOperation'].map((t) => `type ${t} = ${membreDroit(TYPES, t)}`).join('\n')

// Les compilations du fichier : les trois blocs de src/lib, puis le même ensemble dont le générateur emprunte un nom
// hors de lui — le défaut planté du dernier garde.
const EMPRUNTE = ORIGINE.factureCii.replace("PROFIL_EN16931 = 'urn:cen.eu:en16931:2017'", "PROFIL_EN16931 = formatDate('urn:cen.eu:en16931:2017')")
const COMPILES = {
  blocs: [DECLARATIONS, ORIGINE.montantsFacture, ORIGINE.remiseParLigne, ORIGINE.statutTva, ORIGINE.nomDeLEmetteur, ORIGINE.factureCii].join('\n'),
  emprunte: [DECLARATIONS, ORIGINE.montantsFacture, ORIGINE.remiseParLigne, ORIGINE.statutTva, ORIGINE.nomDeLEmetteur, EMPRUNTE].join('\n'),
}

// La compilation se paye UNE fois par fichier, ici : elle relit et vérifie la bibliothèque standard, et refaite dans
// chaque test elle approchait les 5 s de Vitest sous la charge de la barrière. Son délai est déclaré pour elle seule,
// comme celui du garde du code mort des Edge Functions ; celui des tests ne change pas.
let compiles: Record<keyof typeof COMPILES, string[]>
beforeAll(() => {
  compiles = diagnostics(COMPILES)
}, 60_000)

// ── Les épreuves : une par export des blocs, sur des entrées qui couvrent ses branches ────────────────────────────
const LIGNES: [number, number, number][] = [
  [1, 100, 20], [1, 100, 10], [1, 100, 5.5], [1, 100, 2.1], [1, 100, 0], [3, 33.33, 20], [7, 14.29, 5.5],
  [1, 0.005, 20], [1, 0.015, 20], [2, 0.005, 20], [1.5, 19.99, 20], [0.25, 80, 10], [12, 8.33, 2.1], [1, 1234.56, 20],
  [-1, 100, 20], [-3, 33.33, 20], [-1, 0.005, 20], [-1.5, 19.99, 5.5], [0, 100, 20], [-1, 0.125, 0], [-1, 0.004, 20],
  // Les trois lignes de la correction de la facture (31/10/2026), que la virgule flottante arrondissait d'un centime
  // vers zéro ; leurs avoirs ; des écritures exponentielles (`String` les donne ainsi) ; et des valeurs qui ne sont pas
  // des nombres finis.
  [0.5, 32.05, 20], [0.5, 2.01, 20], [1.5, 0.15, 20], [-0.5, 32.05, 20], [-1.5, 0.15, 10], [1, 1e-7, 20], [2e21, 1, 20],
  [1e-7, 1e7, 20], [Number.NaN, 1, 20], [1, Number.POSITIVE_INFINITY, 20], [1, 1, Number.NaN],
]
// L'arrondi du HT déplace la TVA d'un centime sur ces lignes seulement : sans elles, une copie qui calculerait la
// TVA sur le produit brut passerait (cas trouvés par recherche exhaustive, voir le test qui le vérifie). À 20 %, le demi
// éloigné de zéro ne le fait jamais — un HT arrondi ne passe jamais une frontière que le produit brut ne passe pas — :
// les lignes à 20 % d'hier ne le faisaient que par l'arrondi binaire, que la correction de la facture a ôté. À 10 %,
// 5,5 % et 2,1 %, si.
const DEMI_CENTIME: [number, number, number][] = [[1, 0.045, 10], [1, 0.091, 5.5], [1, 0.235, 2.1], [1, 1.191, 2.1], [-1, 0.045, 10]]
// Des remises (RL4) : nulle, au centime, entières, jusqu'au brut et au-delà, et ce qui n'est pas un nombre entier sûr.
const REMISES: (number | null)[] = [null, 0, 1, 50, 2450, 10000, 99999, 100000, -1, 1.5, 2 ** 53, Number.NaN]
const STATUTS: (StatutTva | null)[] = [null, 'redevable', 'franchise', 'exonere']
const ARTICLES: (ArticleExoneration | null)[] = [null, ...statut.EXONERATIONS.map((e) => e.code)]
const TAUX = [0, 2.1, 5.5, 8.5, 10, 20, -1]
const IDENTIFIANTS = [null, undefined, '', '123456782', '123456789', '12345678200010', '12345678200011', '35600000000048',
  '35600000012345', ' 123 456 782 ', '123456782 00010', 'abcdefghi']
const ADRESSES = [null, '', '1 rue de la Paix\n75002 Paris', '1 rue X\nBât. B\nEscalier 3\n69001 Lyon', 'Une seule ligne 13001 Marseille',
  'Rue\n\n  \nVille', '12 avenue Foch\r\n75116   Paris\r\nFrance']
// Des lectures de l'acompte d'un devis : lues, absentes, d'une autre forme (P5b4a).
const LECTURES_D_ACOMPTE: Parameters<typeof cii.acompteLu>[] = [
  [{ acompte: false, date_versement_acompte: null }, [], null, []],
  [{ acompte: true, date_versement_acompte: '2026-08-28' }, [{ ordre: 1, reprise_facture_id: null }], null, []],
  [{}, [{ ordre: 1 }, { ordre: 2, reprise_facture_id: 'a1' }, { ordre: 3, reprise_facture_id: 7 }], {}, [{ id: 'a1', numero: 'F1', date_emission: '2026-09-01' }]],
  [{ acompte: 'oui', date_versement_acompte: 20260828 }, [], { acompte: true }, [{ id: 'a1', numero: null, date_emission: '2026-09-01', acompte: true }]],
]
const DENOMINATIONS = ['Démo Conseil SARL', '', '  ', null, undefined]
const essai = (f: () => unknown) => {
  try {
    return f()
  } catch (e) {
    return { leve: String(e) }
  }
}

const EPREUVES: Record<string, (m: Execute) => unknown> = {
  calculerLigne: (m) => [...LIGNES, ...DEMI_CENTIME].map(([q, p, t]) => m.calculerLigne(q, p, t)),
  centimesDeLaLigneRemisee: (m) => [...LIGNES, ...DEMI_CENTIME].flatMap(([q, p, t]) => [false, true].flatMap((avoir) =>
    REMISES.map((r) => m.centimesDeLaLigneRemisee(q, p, t, avoir, r)))),
  EXONERATIONS: (m) => m.EXONERATIONS,
  exonerationDe: (m) => ARTICLES.map((a) => m.exonerationDe(a)),
  MENTION_FRANCHISE: (m) => m.MENTION_FRANCHISE,
  VATEX_FRANCHISE: (m) => m.VATEX_FRANCHISE,
  motifExoneration: (m) => STATUTS.flatMap((s) => ARTICLES.map((a) => m.motifExoneration(s, a))),
  refusTauxPositif: (m) => STATUTS.flatMap((s) => TAUX.map((t) => m.refusTauxPositif(s, t))),
  PROFIL_EN16931: (m) => m.PROFIL_EN16931,
  UNITE_GENERIQUE: (m) => m.UNITE_GENERIQUE,
  TAUX_ADMIS: (m) => m.TAUX_ADMIS,
  SCHEMA_ADRESSE_ELECTRONIQUE: (m) => m.SCHEMA_ADRESSE_ELECTRONIQUE,
  sirenValide: (m) => IDENTIFIANTS.map((s) => m.sirenValide(s)),
  siretValide: (m) => IDENTIFIANTS.map((s) => m.siretValide(s)),
  sirenDe: (m) => IDENTIFIANTS.map((s) => m.sirenDe(s)),
  numeroTvaFrancais: (m) => ['123456782', '100000207', '987654324', '000000000'].map((s) => m.numeroTvaFrancais(s)),
  adresseStructuree: (m) => ADRESSES.map((a) => m.adresseStructuree(a)),
  montantsDuDocument: (m) => EXEMPLES.flatMap((e) => [null, { code: statut.VATEX_FRANCHISE, texte: statut.MENTION_FRANCHISE }]
    .map((motif) => essai(() => m.montantsDuDocument(e.donnees.facture, e.donnees.lignes, motif)))),
  decimal: (m) => ([[1.005, 2], [12.5, 0], [0.000001, 6], [-3.14159, 4], [1e21, 2], [Number.NaN, 2], [Infinity, 2], [-0, 2]] as const)
    .map(([x, d]) => m.decimal(x, d)),
  numeroAdmis: (m) => ['F2026-0001', ' F1', 'F1 ', 'F 1', 'F  1', 'x'.repeat(35), 'x'.repeat(36), 'A2026-0001', ''].map((n) => m.numeroAdmis(n)),
  // Chaque exemple aussi coché « déjà payée » (MANQ2-Q1 (A)) : le cadre B2, S2 ou M2, ou le refus d'un avoir et d'une finale.
  refusEmission: (m) => [...EXEMPLES.map((e) => m.refusEmission(e.donnees)), ...CAS_DE_REFUS.map(([, c]) => m.refusEmission(donnees(c))),
    ...EXEMPLES.map((e) => m.refusEmission(dejaPayee(e.donnees)))],
  cadreDeFacturation: (m) => (['biens', 'services', 'mixte'] as const).map((n) => m.cadreDeFacturation(n)),
  cadreDUneFactureDejaPayee: (m) => (['biens', 'services', 'mixte'] as const).map((n) => m.cadreDUneFactureDejaPayee(n)),
  REFUS_DE_LA_CASE_DEJA_PAYEE: (m) => m.REFUS_DE_LA_CASE_DEJA_PAYEE,
  // Les deux premiers exemples sont d'avant A7 ; les exemples « figee-… » ont figé leurs mentions, que le dossier ne change pas.
  // La dénomination figée (FACT-Q5) : présente, blanche ou absente, sur une facture d'avant comme sur une figée.
  donneesDeLaFacture: (m) => [...EXEMPLES.slice(0, 2), ...EXEMPLES.filter((x) => x.nom.startsWith('figee-'))].flatMap((e) => STATUTS.flatMap((s) => IDENTIFIANTS.flatMap((siret) =>
    [false, true].flatMap((attribue) => DENOMINATIONS.map((denomination) => m.donneesDeLaFacture(
      { ...e.donnees.facture, emetteur_nom: 'Démo', emetteur_siret: siret ?? null, emetteur_adresse: null, denomination_imprimee: denomination }, e.donnees.lignes,
      { statut_tva: s, article_exoneration: s === 'exonere' ? 'cgi_261_4_1' : null, numero_tva_attribue: attribue },
      e.donnees.origine, cii.SANS_ACOMPTE_CII, '2026-10-08')))))),
  nomDeLEmetteur: (m) => [true, false, undefined].flatMap((mentions_figees) => DENOMINATIONS.flatMap((denomination_imprimee) =>
    ['nom-interne', null].map((emetteur_nom) => m.nomDeLEmetteur({ mentions_figees, denomination_imprimee, emetteur_nom })))),
  factureCii: (m) => [...EXEMPLES.map((e) => m.factureCii(e.donnees)), ...CAS_DE_REFUS.map(([, c]) => m.factureCii(donnees(c))),
    ...EXEMPLES.map((e) => m.factureCii(dejaPayee(e.donnees)))],
  SANS_ACOMPTE_CII: (m) => m.SANS_ACOMPTE_CII,
  INDEMNITE_DE_RECOUVREMENT: (m) => m.INDEMNITE_DE_RECOUVREMENT,
  MOYENS_DE_PAIEMENT_CII: (m) => m.MOYENS_DE_PAIEMENT_CII,
  conditionsFigees: (m) => ([null, 'assujetti', 'organisme_public', 'non_assujetti', 'etranger'] as const).flatMap((t) =>
    [null, '', 'virement', 'effet', 'inconnu'].flatMap((moyen) => [null, '', 'Escompte : 1 % à 8 jours.'].map((texte) =>
      m.conditionsFigees({ type_client: t, moyen_prefere: moyen, escompte: texte, penalites: texte })))),
  acompteLu: (m) => LECTURES_D_ACOMPTE.map(([f, l, o, r]) => m.acompteLu(f, l, o, r)),
}

function exportsDe(bloc: string): string[] {
  return [...bloc.matchAll(/^export (?:function|const) (\w+)/gm)].map((m) => m[1])
}

// Les épreuves des exports que les blocs exécutés portent : une fonction qui ne recopie que les montants (send-email)
// ne se juge que sur eux. Chaque bloc a au moins un export, si bien qu'aucune copie ne passe sans épreuve.
function comparer(executes: Execute, ou: string, blocs: string[]) {
  const portes = new Set(exportsDe(blocs.join('\n')))
  expect(portes.size, `${ou} : aucun export dans les blocs exécutés`).toBeGreaterThan(0)
  for (const [nom, epreuve] of Object.entries(EPREUVES)) {
    if (portes.has(nom)) expect(epreuve(executes), `${ou} : ${nom}`).toEqual(epreuve(ORIGINAUX))
  }
}

// ── Les Edge Functions ────────────────────────────────────────────────────────────────────────────────────────────
const DOSSIER = new URL('../../supabase/functions/', import.meta.url)
const sourceDe = (fonction: string) => readFileSync(new URL(`${fonction}/index.ts`, DOSSIER), 'utf8')
const FONCTIONS = readdirSync(DOSSIER, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(new URL(`${d.name}/index.ts`, DOSSIER)))
  .map((d) => d.name)
  .sort()
const PORTEUSES = FONCTIONS.filter((f) => BLOCS.some((b) => porte(sourceDe(f), b)))
const GENERATEUR = BLOCS.find((b) => b.nom === 'factureCii') as Bloc

/** Ce que chaque fonction qui porte le générateur fait : assembler la facture comme l'écran, la juger, puis la produire. */
function cablage(source: string, blocs: string[], ou: string) {
  const code = horsDesBlocs(source, blocs)
  expect(code, `${ou} : le gestionnaire n'assemble pas la facture par donneesDeLaFacture`).toMatch(/\bdonneesDeLaFacture\(/)
  expect(code, `${ou} : le gestionnaire n'appelle pas refusEmission`).toMatch(/\brefusEmission\(/)
  expect(code, `${ou} : le gestionnaire n'appelle pas factureCii`).toMatch(/\bfactureCii\(/)
}

// Les colonnes d'une facture en base que le générateur lit, et elles seules : le compilateur refuse ici une clé de trop
// ou de moins. Une colonne que la fonction ne lit pas arriverait `undefined` au générateur, qui la tiendrait pour vide
// sans rien dire — une option pour les débits, une adresse de livraison perdues en route.
const LUES_PAR_LE_GENERATEUR: Record<keyof FactureEnBase, true> = {
  numero: true, statut: true, type: true, date_emission: true, date_echeance: true, tiers_nom: true, tiers_adresse: true,
  tiers_siret: true, montant_ht: true, montant_tva: true, montant_ttc: true, mentions_legales: true, type_client: true,
  tiers_siren: true, tiers_adresse_electronique: true, code_service: true, numero_engagement: true, nature_operation: true,
  date_prestation: true, periode_debut: true, periode_fin: true, livraison_adresse: true, livraison_code_postal: true,
  livraison_ville: true, livraison_pays: true, option_debits: true, emetteur_nom: true, emetteur_siret: true,
  emetteur_adresse: true,
  // La dénomination figée, le nom du vendeur (BT-27) d'une facture figée depuis FACT-Q5 : sans elle, la fonction transmettrait
  // le nom interne du dossier quand le papier imprime la dénomination.
  denomination_imprimee: true,
  // Ce que la facture a figé (A7a), que le CII lit depuis A7c : sans elles, la fonction transmettrait le statut et le numéro
  // de TVA du dossier d'aujourd'hui, et ni le RIB ni les conditions de paiement que le papier imprime.
  mentions_figees: true, statut_tva: true, article_exoneration: true, numero_tva_attribue: true, numero_tva_imprime: true,
  moyen_prefere: true, escompte: true, penalites: true, iban_imprime: true, bic_imprime: true, titulaire_imprime: true,
  // La case « déjà payée » (MANQ2-Q1 (A)) : sans elle, une facture cochée partirait sous le cadre d'hier (S1 au lieu de S2). Sa
  // colonne n'est pas en base (préparée n° 44) : la fonction ne la lit que sous sa constante (`LUES_SOUS_UNE_CONSTANTE`).
  deja_payee: true,
}

// Les colonnes que le générateur lit et qu'une préparée pose : la fonction ne les nomme que sous la constante qui suit le drapeau
// de leur migration, et le garde qui suit la juge à part.
const LUES_SOUS_UNE_CONSTANTE: Readonly<Record<string, string>> = { deja_payee: 'FACTURE_DEJA_PAYEE_EN_BASE' }

// De même les colonnes du DOSSIER que le générateur lit : sans `numero_tva_attribue`, un dossier en franchise qui a un
// numéro de TVA verrait ses factures refusées par la fonction alors que l'écran les dit transmissibles.
const LUES_DU_DOSSIER: Record<keyof DossierCii, true> = { statut_tva: true, article_exoneration: true, numero_tva_attribue: true }

/** Les colonnes d'un `const NOM = "…" + "…"`, telles que la fonction les passe à `.select(`. */
function colonnesDe(source: string, nom: string, ou: string): string[] {
  const m = new RegExp(`^const ${nom} = ((?:"[^"]*"\\s*\\+\\s*)*"[^"]*")`, 'm').exec(source)
  expect(m, `${ou} : la liste ${nom} introuvable`).not.toBeNull()
  return [...(m as RegExpExecArray)[1].matchAll(/"([^"]*)"/g)].map((x) => x[1]).join('').split(',').map((c) => c.trim())
}

describe('les blocs de facturation recopiés dans les Edge Functions', () => {
  it.each(FONCTIONS.filter((f) => porte(sourceDe(f), GENERATEUR)))(
    '%s : lit en base chaque colonne que le générateur lit, et pas les notes',
    (fonction) => {
      const source = sourceDe(fonction)
      expect(source, fonction).toContain('.select(COLONNES_FACTURE)')
      const lues = colonnesDe(source, 'COLONNES_FACTURE', fonction)
      for (const c of Object.keys(LUES_PAR_LE_GENERATEUR)) {
        if (!(c in LUES_SOUS_UNE_CONSTANTE)) expect(lues, `${fonction} : ${c}`).toContain(c)
      }
      // Les notes ne figurent pas sur la facture — le client qui porte la case « Ventes » les lit, l'acheteur jamais : la
      // fonction qui transmet ne les lit même pas.
      expect(lues).not.toContain('notes')
    },
  )

  it.each(FONCTIONS.filter((f) => porte(sourceDe(f), GENERATEUR)))(
    '%s : lit du dossier chaque colonne que le générateur en lit',
    (fonction) => {
      const lectures = [...sourceDe(fonction).matchAll(/\.from\("dossiers"\)\s*\.select\("([^"]*)"\)/g)]
        .map((m) => m[1].split(',').map((c) => c.trim()))
      // Une lecture au moins porte tout ce que le générateur lit ; aucune autre forme n'est reconnue.
      expect(lectures.length, `${fonction} : aucune lecture du dossier reconnue`).toBeGreaterThan(0)
      expect(lectures.some((cols) => Object.keys(LUES_DU_DOSSIER).every((c) => cols.includes(c))),
        `${fonction} : ${JSON.stringify(lectures)}`).toBe(true)
    },
  )

  it('plancher : les deux fonctions qui transmettent une facture portent le générateur', () => {
    expect(FONCTIONS.filter((f) => porte(sourceDe(f), GENERATEUR))).toEqual(expect.arrayContaining(['plateforme-agreee', 'superpdp-emit']))
  })

  it('plancher : send-email porte les blocs des montants, de la remise et du nom de l’émetteur, pas le générateur, et le HT de chaque ligne de l’e-mail en vient', () => {
    const source = sourceDe('send-email')
    expect(BLOCS.filter((b) => porte(source, b)).map((b) => b.nom)).toEqual(['montantsFacture', 'remiseParLigne', 'nomDeLEmetteur'])
    const code = horsDesBlocs(source, controler(source, 'send-email'))
    // La facture (RL5 bis) : sans remise, le HT d'hier ; remisée, le net du bloc remiseParLigne. Le devis : le HT d'hier.
    expect(code).toContain('const ht = remise === null ? calculerLigne(l.quantite, l.prix_unitaire_ht, l.taux_tva).montant_ht : htNetDeLaLigne(l, facture.type === "avoir", remise)')
    expect(code).toContain('  const net = centimesDeLaLigneRemisee(l.quantite, l.prix_unitaire_ht, l.taux_tva, avoir, remise).ht\n')
    expect(code).toContain('    const ht = calculerLigne(l.quantite, l.prix_unitaire_ht, l.taux_tva).montant_ht\n')
    // Plus aucun HT calculé à part, en virgule flottante : c'était l'écart d'un centime avec la facture.
    expect(code).not.toMatch(/Math\.round\(\s*l\.quantite\s*\*/)
    expect(colonnesDe(source, 'COLONNES_DES_LIGNES', 'send-email')).toContain('taux_tva')
  })

  it.each(PORTEUSES)('%s : les blocs au caractère près, exécutés seuls dans son ordre, et le générateur appelé', (fonction) => {
    const source = sourceDe(fonction)
    const blocs = controler(source, fonction)
    comparer(executer(blocs), fonction, blocs)
    if (porte(source, GENERATEUR)) cablage(source, blocs, fonction)
  })

  // L'acompte d'un devis (P5b4a, P5b4c) : `main` reste déployable sur la production d'aujourd'hui, qui n'a pas les colonnes
  // de la migration `acomptes_des_devis`. Une fonction ne les nomme que sous sa constante, levée avec `ACOMPTES_PREVUS` :
  // les deux qui transmettent une facture (le CII) et send-email (l'e-mail d'une facture d'acompte). Le garde part de
  // TOUTES les fonctions : une constante qui apparaîtrait ailleurs, ou disparaîtrait d'ici, le fait tomber.
  const LECTURES_DE_L_ACOMPTE: Record<string, { lecture: string; sans: string; cablage: readonly (string | RegExp)[] }> = {
    'superpdp-emit': {
      lecture: 'acompteDeLaFacture', sans: 'SANS_ACOMPTE_CII',
      cablage: [/const acompte = await acompteDeLaFacture\(admin, dossierId, factureId, /, ', origine, acompte, dateDeParis(Date.now()))'],
    },
    'plateforme-agreee': {
      lecture: 'acompteDeLaFacture', sans: 'SANS_ACOMPTE_CII',
      cablage: [/const acompte = await acompteDeLaFacture\(admin, dossierId, factureId, /, ', origine, acompte, dateDeParis(Date.now()))'],
    },
    'send-email': {
      lecture: 'acompteDeLEmail', sans: 'SANS_ACOMPTE_EMAIL',
      cablage: ['const acompte = await acompteDeLEmail(admin, dossierId, factureId)', 'return json({ error: acompte.erreur }, 503)', ', messagePerso, acompte, corrigee.origine, transmise.recue)'],
    },
  }

  it('plancher : la constante ACOMPTES_EN_BASE vit dans ces trois fonctions, et nulle part ailleurs', () => {
    expect(FONCTIONS.filter((f) => sourceDe(f).includes('ACOMPTES_EN_BASE')).sort()).toEqual(Object.keys(LECTURES_DE_L_ACOMPTE).sort())
    expect(FONCTIONS.filter((f) => porte(sourceDe(f), GENERATEUR)).every((f) => f in LECTURES_DE_L_ACOMPTE)).toBe(true)
  })

  it.each(Object.keys(LECTURES_DE_L_ACOMPTE))(
    '%s : l’acompte d’un devis se lit sous ACOMPTES_EN_BASE, qui suit ACOMPTES_PREVUS ; baissée, rien de neuf n’est lu',
    (fonction) => {
      const { lecture, sans, cablage } = LECTURES_DE_L_ACOMPTE[fonction]
      const source = sourceDe(fonction)
      const code = horsDesBlocs(source, controler(source, fonction))
      const constante = /^const ACOMPTES_EN_BASE = (true|false)$/m.exec(code)
      expect(constante, `${fonction} : la constante ACOMPTES_EN_BASE introuvable`).not.toBeNull()
      expect((constante as RegExpExecArray)[1] === 'true').toBe(ACOMPTES_PREVUS)
      expect(code.match(/const ACOMPTES_EN_BASE = /g), `${fonction} : la constante posée plus d’une fois`).toHaveLength(1)
      // La lecture : une seule fonction, qui rend sa valeur « sans acompte » avant toute lecture tant que la constante est
      // baissée.
      const debutLecture = code.indexOf(`async function ${lecture}(`)
      const garde = code.indexOf(`  if (!ACOMPTES_EN_BASE) return ${sans}\n`, debutLecture)
      const finLecture = code.indexOf('\n}\n', garde)
      expect(debutLecture, `${fonction} : la lecture de l’acompte introuvable`).toBeGreaterThan(-1)
      expect(garde, `${fonction} : la lecture ne commence pas par sa garde`).toBeGreaterThan(debutLecture)
      expect(code.slice(debutLecture, garde)).not.toMatch(/\.from\(/)
      expect(code.match(/ACOMPTES_EN_BASE/g), `${fonction} : la constante lue hors de sa garde`).toHaveLength(2)
      // Hors de cette lecture, aucune colonne de l'acompte n'est nommée.
      const ailleurs = code.slice(0, debutLecture) + code.slice(finLecture)
      for (const colonne of ['acompte, date_versement_acompte', 'reprise_facture_id', '"acompte"', 'date_emission, acompte']) {
        expect(ailleurs, `${fonction} : ${colonne} nommé hors de la lecture gardée`).not.toContain(colonne)
      }
      expect(ailleurs, `${fonction} : une lecture hors de la garde nomme l’acompte`).not.toMatch(/\.select\("[^"]*\bacompte\b/)
      // Le gestionnaire la lit et la passe à ce qui l'écrit (le générateur, ou l'e-mail).
      for (const attendu of cablage) {
        if (typeof attendu === 'string') expect(code, `${fonction} : ${attendu}`).toContain(attendu)
        else expect(code).toMatch(attendu)
      }
    },
  )

  // La remise d'une ligne (RL4) : ses deux colonnes ne sont pas en base (préparée n° 42). Une fonction qui transmet une facture
  // ne les nomme que par sa constante, levée avec `REMISES_DES_LIGNES_PREVUES` ; levée, la lecture des lignes les porte, et le
  // générateur reçoit la remise de chaque ligne. Le garde part de TOUTES les fonctions.
  it('plancher : la constante REMISES_DES_LIGNES_EN_BASE vit dans les deux fonctions qui transmettent une facture et dans send-email (RL5 bis), et nulle part ailleurs', () => {
    expect(FONCTIONS.filter((f) => sourceDe(f).includes('REMISES_DES_LIGNES_EN_BASE')).sort()).toEqual(['plateforme-agreee', 'send-email', 'superpdp-emit'])
    expect(FONCTIONS.filter((f) => porte(sourceDe(f), GENERATEUR)).sort()).toEqual(['plateforme-agreee', 'superpdp-emit'])
  })

  it.each(['superpdp-emit', 'plateforme-agreee'])(
    '%s : les lignes se lisent par COLONNES_DES_LIGNES, qui nomme la remise sous REMISES_DES_LIGNES_EN_BASE, liée à REMISES_DES_LIGNES_PREVUES',
    (fonction) => {
      const source = sourceDe(fonction)
      const code = horsDesBlocs(source, controler(source, fonction))
      const constante = /^const REMISES_DES_LIGNES_EN_BASE = (true|false)$/m.exec(code)
      expect(constante, `${fonction} : la constante introuvable`).not.toBeNull()
      expect((constante as RegExpExecArray)[1] === 'true').toBe(REMISES_DES_LIGNES_PREVUES)
      expect(code.match(/REMISES_DES_LIGNES_EN_BASE/g), `${fonction} : la constante lue hors de la liste des colonnes`).toHaveLength(2)
      expect(code).toContain('const COLONNES_DES_LIGNES = "ordre, designation, quantite, prix_unitaire_ht, taux_tva, unite, reference"\n'
        + '  + (REMISES_DES_LIGNES_EN_BASE ? ", remise_centimes, remise_motif" : "")\n')
      // La seule lecture des lignes du générateur passe par cette liste, son compte exact annoncé (revue de sécurité du
      // 12/12/2026 : une lecture tronquée en silence transmettait un détail coupé) ; aucune autre ne nomme la remise.
      expect(code.match(/\.select\(COLONNES_DES_LIGNES, \{ count: "exact" \}\)/g), `${fonction} : la lecture des lignes`).toHaveLength(1)
      expect(code.match(/remise_centimes|remise_motif/g), `${fonction} : la remise nommée hors de la liste`).toHaveLength(2)
      expect(code).toMatch(/\.from\("facture_lignes"\)\s*\.select\(COLONNES_DES_LIGNES, \{ count: "exact" \}\)/)
    },
  )

  // La case « déjà payée » (MANQ2-Q1 (A)) : sa colonne n'est pas en base (préparée n° 44). Les deux fonctions qui transmettent une
  // facture ne la nomment que par leur constante, levée avec `FACTURE_DEJA_PAYEE_PREVUE` ; baissée, leur lecture de la facture est
  // celle d'hier AU CARACTÈRE PRÈS, et le générateur lit toute facture sans la case. Le garde part de TOUTES les fonctions.
  it('plancher : la constante FACTURE_DEJA_PAYEE_EN_BASE vit dans les deux fonctions qui transmettent une facture, et nulle part ailleurs', () => {
    expect(FONCTIONS.filter((f) => sourceDe(f).includes('FACTURE_DEJA_PAYEE_EN_BASE')).sort()).toEqual(['plateforme-agreee', 'superpdp-emit'])
    expect(Object.values(LUES_SOUS_UNE_CONSTANTE)).toEqual(['FACTURE_DEJA_PAYEE_EN_BASE'])
  })

  it.each(['superpdp-emit', 'plateforme-agreee'])(
    '%s : la facture se lit par COLONNES_FACTURE, qui nomme la case « déjà payée » sous FACTURE_DEJA_PAYEE_EN_BASE, liée à FACTURE_DEJA_PAYEE_PREVUE ; baissée, la lecture d’hier',
    (fonction) => {
      const source = sourceDe(fonction)
      const code = horsDesBlocs(source, controler(source, fonction))
      const constante = /^const FACTURE_DEJA_PAYEE_EN_BASE = (true|false)$/m.exec(code)
      expect(constante, `${fonction} : la constante introuvable`).not.toBeNull()
      expect((constante as RegExpExecArray)[1] === 'true').toBe(FACTURE_DEJA_PAYEE_PREVUE)
      // Hors des commentaires : posée une fois, lue par la liste des colonnes seulement ; la colonne nommée là seulement.
      const sansCommentaires = code.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n')
      expect(sansCommentaires.match(/FACTURE_DEJA_PAYEE_EN_BASE/g), `${fonction} : la constante lue hors de la liste`).toHaveLength(2)
      expect(sansCommentaires.match(/deja_payee/g), `${fonction} : la case nommée hors de la liste`).toHaveLength(1)
      expect(code).toContain('  "denomination_imprimee"\n  + (FACTURE_DEJA_PAYEE_EN_BASE ? ", deja_payee" : "")\n')
      expect(code.match(/\.select\(COLONNES_FACTURE\)/g)?.length, `${fonction} : la lecture de la facture`).toBeGreaterThan(0)
      // Ce que la liste vaut, la constante baissée puis levée : baissée, les colonnes que le garde d'en haut lit, et rien d'autre.
      const m = /^const COLONNES_FACTURE = ((?:"[^"]*"\s*\+\s*)*"[^"]*"\n  \+ \(FACTURE_DEJA_PAYEE_EN_BASE \? "[^"]*" : ""\))$/m.exec(code)
      expect(m, `${fonction} : la liste COLONNES_FACTURE introuvable`).not.toBeNull()
      const valeur = (levee: boolean) => new Function('FACTURE_DEJA_PAYEE_EN_BASE', `return ${(m as RegExpExecArray)[1]}`)(levee) as string
      const hier = colonnesDe(source, 'COLONNES_FACTURE', fonction).join(', ')
      expect(valeur(false)).toBe(hier)
      expect(valeur(true)).toBe(`${hier}, deja_payee`)
      expect(hier).not.toContain('deja_payee')
    },
  )

  // send-email (RL5 bis) : l'e-mail d'une facture et le reste dû d'une relance lisent la remise sous la même constante, liée
  // à `REMISES_DES_LIGNES_PREVUES`. Baissée, ses deux listes valent AU CARACTÈRE PRÈS les deux lectures d'hier — rien de neuf
  // n'est demandé à la base, et sans remise lue chaque ligne se calcule comme hier.
  it('send-email : les lignes se lisent par COLONNES_DES_LIGNES et COLONNES_DU_RESTE_DU, qui ne nomment la remise que sous REMISES_DES_LIGNES_EN_BASE ; baissée, les lectures d’hier', () => {
    const source = sourceDe('send-email')
    const code = horsDesBlocs(source, controler(source, 'send-email'))
    const constante = /^const REMISES_DES_LIGNES_EN_BASE = (true|false)$/m.exec(code)
    expect(constante, 'send-email : la constante introuvable').not.toBeNull()
    expect((constante as RegExpExecArray)[1] === 'true').toBe(REMISES_DES_LIGNES_PREVUES)
    // Hors des commentaires : posée une fois, lue par les deux listes seulement.
    const sansCommentaires = code.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n')
    expect(sansCommentaires.match(/REMISES_DES_LIGNES_EN_BASE/g), 'send-email : la constante lue hors des deux listes').toHaveLength(3)
    expect(code).toContain('const COLONNES_DES_LIGNES = "designation, quantite, prix_unitaire_ht, taux_tva"\n'
      + '  + (REMISES_DES_LIGNES_EN_BASE ? ", remise_centimes, remise_motif" : "")\n')
    expect(code).toContain('const COLONNES_DU_RESTE_DU = "quantite, prix_unitaire_ht, taux_tva"\n'
      + '  + (REMISES_DES_LIGNES_EN_BASE ? ", remise_centimes" : "")\n')
    // Chaque lecture des lignes passe par sa liste ; aucune n'écrit plus ses colonnes en dur, ni ne nomme la remise.
    expect(code).toMatch(/\.from\("facture_lignes"\)\s*\.select\(COLONNES_DES_LIGNES, \{ count: "exact" \}\)/)
    expect(code).toMatch(/\.from\("facture_lignes"\)\.select\(COLONNES_DU_RESTE_DU, \{ count: "exact" \}\)/)
    expect(code).not.toMatch(/\.from\("facture_lignes"\)\s*\.select\("/)
    expect(code).not.toMatch(/\.select\("[^"]*remise/)
    // Ce que les listes valent, la constante baissée puis levée : baissée, les deux lectures d'avant RL5 bis, à l'octet.
    const valeur = (nom: string, levee: boolean): string => {
      const m = new RegExp(`^const ${nom} = ("[^"]*"\\n  \\+ \\(REMISES_DES_LIGNES_EN_BASE \\? "[^"]*" : ""\\))$`, 'm').exec(code)
      expect(m, `send-email : la liste ${nom} introuvable`).not.toBeNull()
      return new Function('REMISES_DES_LIGNES_EN_BASE', `return ${(m as RegExpExecArray)[1]}`)(levee) as string
    }
    expect(valeur('COLONNES_DES_LIGNES', false)).toBe('designation, quantite, prix_unitaire_ht, taux_tva')
    expect(valeur('COLONNES_DU_RESTE_DU', false)).toBe('quantite, prix_unitaire_ht, taux_tva')
    expect(valeur('COLONNES_DES_LIGNES', true)).toBe('designation, quantite, prix_unitaire_ht, taux_tva, remise_centimes, remise_motif')
    expect(valeur('COLONNES_DU_RESTE_DU', true)).toBe('quantite, prix_unitaire_ht, taux_tva, remise_centimes')
  })

  it('superpdp-emit ne garde rien de l’ancien chemin (JSON de Super PDP, conversion, copies d’avant)', () => {
    const source = sourceDe('superpdp-emit')
    for (const reste of ['construireEnInvoice', '/invoices/convert', 'calculerLigneMontants', '── DÉBUT STATUT TVA', 'motifDeLaFacture']) {
      expect(source, reste).not.toContain(reste)
    }
  })
})

describe('les blocs de src/lib', () => {
  it('se compilent seuls, avec les trois types déclarés comme types.ts les déclare', () => {
    expect(compiles.blocs).toEqual([])
  })

  it('exécutés seuls, rendent ce que rendent les modules', () => {
    const blocs = [ORIGINE.montantsFacture, ORIGINE.remiseParLigne, ORIGINE.statutTva, ORIGINE.nomDeLEmetteur, ORIGINE.factureCii]
    comparer(executer(blocs), 'src/lib', blocs)
  })

  it('chaque export d’un bloc a son épreuve, et chaque épreuve son export', () => {
    expect(Object.keys(EPREUVES).sort()).toEqual(BLOCS.flatMap((b) => exportsDe(ORIGINE[b.nom])).sort())
  })

  it('les lignes au demi-centime distinguent bien la TVA du HT arrondi de celle du produit brut', () => {
    for (const [q, p, t] of DEMI_CENTIME) expect(Math.round(q * p * (t / 100) * 100) / 100).not.toBe(montants.calculerLigne(q, p, t).montant_tva)
  })

  it('une facture et ses lignes de types.ts se lisent comme le générateur les lit (vérifié par le compilateur, sans `as`)', () => {
    const facture = (f: FactureEmise): FactureCii => f
    const ligne = (l: FactureLigne): LigneCii => l
    expect([facture, ligne]).toHaveLength(2)
  })
})

// ── Le garde mord : des défauts plantés dans une source qui, sans eux, passe ────────────────────────────────────
const GESTIONNAIRE = 'Deno.serve(() => { const d = donneesDeLaFacture(f, l, s, o, j); const refus = refusEmission(d); '
  + 'const r = factureCii(d); return refus ?? r })'
const SYNTHETIQUE = [DECLARATIONS, ORIGINE.montantsFacture, ORIGINE.remiseParLigne, ORIGINE.statutTva, ORIGINE.nomDeLEmetteur, ORIGINE.factureCii, GESTIONNAIRE].join('\n')

function tout(source: string) {
  const blocs = controler(source, 'synthétique')
  comparer(executer(blocs), 'synthétique', blocs)
  cablage(source, blocs, 'synthétique')
}

/** Vrai si le garde tombe — sur un échec d'assertion, et sur rien d'autre : une erreur d'exécution n'est pas une prise. */
function echoue(f: () => void): boolean {
  try {
    f()
    return false
  } catch (e) {
    return (e as Error).name === 'AssertionError'
  }
}

describe('le garde mord sur un défaut planté', () => {
  it('la source synthétique, elle, passe', () => {
    expect(echoue(() => tout(SYNTHETIQUE))).toBe(false)
  })

  it('un bloc qui dérive d’un caractère (le demi d’un montant négatif arrondi vers +∞, comme Math.round)', () => {
    expect(SYNTHETIQUE).toContain('2n * (reste < 0n ? -reste : reste) >= diviseur')
    expect(echoue(() => tout(SYNTHETIQUE.replace('2n * (reste < 0n ? -reste : reste) >= diviseur', '2n * reste >= diviseur')))).toBe(true)
  })

  it('le même défaut, exécuté : les épreuves le voient aussi, pas seulement la comparaison des textes', () => {
    const derive = ORIGINE.montantsFacture.replace('2n * (reste < 0n ? -reste : reste) >= diviseur', '2n * reste >= diviseur')
    expect(derive).not.toBe(ORIGINE.montantsFacture)
    expect(echoue(() => comparer(executer([derive]), 'dérive', [derive]))).toBe(true)
  })

  it('le générateur sans le bloc des montants', () => {
    expect(echoue(() => tout(SYNTHETIQUE.replace(ORIGINE.montantsFacture, '')))).toBe(true)
  })

  it('le générateur sans le bloc de la remise (RL4)', () => {
    expect(echoue(() => tout(SYNTHETIQUE.replace(ORIGINE.remiseParLigne, '')))).toBe(true)
  })

  it('la remise qui dérive (la TVA du brut gardée sur une ligne remisée) : les épreuves le voient', () => {
    const derive = ORIGINE.remiseParLigne.replace('tva: sansZeroNegatif(tvaDuHt(net, tauxTva))', 'tva: sansZeroNegatif(sens * Math.round(c.montant_tva * 100))')
    expect(derive).not.toBe(ORIGINE.remiseParLigne)
    expect(echoue(() => comparer(executer([ORIGINE.montantsFacture, derive]), 'dérive', [ORIGINE.montantsFacture, derive]))).toBe(true)
  })

  it('le générateur sans le bloc du nom de l’émetteur (FACT-Q5)', () => {
    expect(echoue(() => tout(SYNTHETIQUE.replace(ORIGINE.nomDeLEmetteur, '')))).toBe(true)
  })

  it('le nom de l’émetteur qui dérive (la dénomination d’une facture d’avant, prise aussi) : les épreuves le voient', () => {
    const derive = ORIGINE.nomDeLEmetteur.replace('f.mentions_figees === true && ', '')
    expect(derive).not.toBe(ORIGINE.nomDeLEmetteur)
    expect(echoue(() => comparer(executer([derive]), 'dérive', [derive]))).toBe(true)
  })

  it('une copie sans ses bornes', () => {
    const sansBornes = ORIGINE.statutTva.split('\n').filter((l) => !l.startsWith('// ── ')).join('\n')
    expect(echoue(() => tout(SYNTHETIQUE.replace(ORIGINE.statutTva, sansBornes)))).toBe(true)
  })

  it('un bloc présent deux fois', () => {
    expect(echoue(() => tout(`${SYNTHETIQUE}\n${ORIGINE.montantsFacture}`))).toBe(true)
  })

  it('un type déclaré autrement que types.ts, ou pas déclaré', () => {
    expect(echoue(() => tout(SYNTHETIQUE.replace("type NatureOperation = 'biens' | 'services' | 'mixte'", "type NatureOperation = 'biens' | 'services'")))).toBe(true)
    expect(echoue(() => tout(SYNTHETIQUE.replace(/^type StatutTva = .+$/m, '')))).toBe(true)
  })

  it('un gestionnaire qui n’appelle plus le générateur', () => {
    expect(echoue(() => tout(SYNTHETIQUE.replace('const r = factureCii(d); ', '')))).toBe(true)
    expect(echoue(() => tout(SYNTHETIQUE.replace('const refus = refusEmission(d); ', '')))).toBe(true)
    expect(echoue(() => tout(SYNTHETIQUE.replace('const d = donneesDeLaFacture(f, l, s, o, j); ', '')))).toBe(true)
  })

  it('un bloc qui emprunte un nom hors de lui', () => {
    expect(EMPRUNTE).not.toBe(ORIGINE.factureCii)
    expect(compiles.emprunte.join(' ')).toContain('formatDate')
  })
})
