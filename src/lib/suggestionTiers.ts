import { cleFournisseur, normalizeTiers } from './format'
import { suggererCategorie } from './tiersCategories'
import type { Categorie, Piece, TiersCategorie, TiersCategorieCabinet } from './types'

// Catégorisation en masse par tiers — pensée pour un cabinet qui veut arbitrer une fois par
// fournisseur plutôt qu'une fois par pièce. Sur un import réel, 58 pièces à catégoriser ne
// portaient que 28 tiers distincts : c'est ce rapport-là qu'on exploite.
//
// Le principe qui tient tout : **on pré-remplit, on ne décide pas**. Chaque ligne arrive avec une
// catégorie proposée et l'origine de cette proposition, pour que le cabinet voie d'un coup d'œil ce
// qui est sûr et ce qui demande un regard. Rien n'est écrit sans son clic.

// D'où vient la catégorie proposée, par ordre de fiabilité décroissante.
//   regle   : correspondance déjà apprise pour ce tiers (dossier, puis cabinet). Fiable — c'est un
//             choix que le cabinet a lui-même fait sur une pièce précédente.
//   motcle  : deviné d'après un mot du nom du tiers (voir MOTS_CLES). À vérifier : "assurance" dans
//             un nom désigne presque toujours une prime, mais ça reste une heuristique sur du texte
//             sorti d'un OCR.
//   aucune  : rien de connu, le cabinet choisit.
export type OrigineSuggestion = 'regle' | 'motcle' | 'aucune'

// Mots-clés → code de catégorie. Indexé sur le `code` stable, jamais sur le libellé (modifiable).
// Volontairement court : chaque entrée doit être un mot qui, dans un nom de fournisseur, ne laisse
// guère de doute. Un mot ambigu ferait plus de mal qu'il n'en évite — une mauvaise suggestion validée
// distraitement coûte plus cher qu'une case laissée vide, qui, elle, saute aux yeux.
//
// L'ordre compte : la première entrée dont un mot-clé apparaît dans le nom gagne. Les familles les
// plus spécifiques sont donc placées avant les plus générales.
//
// UN MOT-CLÉ SE RECONNAÎT EN MOT ENTIER (relecture du 01/01/2027, categories-dossier#2) : hier cherché comme un bout de texte,
// « auberge » tombait en déplacements par « uber », « Espresso » et « Essonne » par « esso », « Pharmacie Bailly » en loyer
// par « bail ». Le nom et le mot-clé se découpent en mots (sans accents ni ponctuation) ; un mot-clé de plusieurs mots
// (« caisse d epargne ») est une suite de mots entiers. Le pluriel d'un mot s'écrit à part quand il se rencontre.
// « conseil » est retiré : « Conseil départemental de l'Ordre des médecins » (la cotisation ordinale) n'est pas un honoraire.
const MOTS_CLES: { code: string; mots: string[] }[] = [
  { code: 'assurance', mots: ['assurance', 'assurances', 'mutuelle', 'prevoyance', 'macsf', 'swisslife', 'axa', 'allianz', 'maaf', 'matmut', 'groupama'] },
  { code: 'frais_bancaires', mots: ['banque', 'banques', 'caisse d epargne', 'credit agricole', 'bnp', 'societe generale', 'lcl', 'qonto', 'revolut'] },
  { code: 'loyer', mots: ['loyer', 'loyers', 'bail', 'sci', 'foncier', 'fonciere', 'immobilier', 'immobiliere'] },
  { code: 'carburant_deplacements', mots: ['total', 'totalenergies', 'esso', 'avia', 'bp', 'shell', 'sncf', 'ulys', 'vinci autoroute', 'vinci autoroutes', 'peage', 'peages', 'taxi', 'taxis', 'uber'] },
  { code: 'honoraires', mots: ['avocat', 'avocats', 'notaire', 'notaires', 'expert comptable', 'comptable', 'huissier'] },
]

// L'ASSURANCE MALADIE N'EST PAS UNE ASSURANCE (categories-dossier#2) : la CPAM verse les indemnités journalières, une
// RECETTE, et « Caisse Primaire d'Assurance Maladie » tombait en « Assurance », une charge, pour tout le groupe d'un clic.
// Un nom qui désigne un organisme de la sécurité sociale ne reçoit aucune proposition : le cabinet choisit.
const ORGANISMES_SOCIAUX: string[] = ['cpam', 'caisse primaire', 'assurance maladie', 'assurance retraite', 'assurance vieillesse']

// Les mots d'un nom, sans accents ni ponctuation : un OCR rend « prévoyance » ou « prevoyance » selon la qualité du scan,
// et « d'épargne », « d epargne » ou « d'Epargne ».
function motsDe(texte: string): string[] {
  return texte.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter((m) => m.length > 0)
}

// Le mot-clé (un ou plusieurs mots) paraît-il, mots entiers et dans l'ordre, parmi les mots du nom ?
function contientLesMots(nom: readonly string[], motCle: string): boolean {
  const cherches = motsDe(motCle)
  if (cherches.length === 0) return false
  for (let i = 0; i + cherches.length <= nom.length; i++) {
    if (cherches.every((m, j) => nom[i + j] === m)) return true
  }
  return false
}

export function categorieParMotCle(tiers: string, categories: Categorie[]): string | null {
  const nom = motsDe(normalizeTiers(tiers))
  if (nom.length === 0) return null
  if (ORGANISMES_SOCIAUX.some((o) => contientLesMots(nom, o))) return null
  for (const { code, mots } of MOTS_CLES) {
    if (!mots.some((mot) => contientLesMots(nom, mot))) continue
    const categorie = categories.find((c) => c.code === code)
    if (categorie) return categorie.id
  }
  return null
}

// Une ligne de l'écran de catégorisation : un tiers, ce qu'il représente, et ce qu'on propose.
export interface GroupeTiers {
  // Clé de correspondance — c'est elle qui sera écrite dans `tiers_categories`, et c'est aussi elle
  // que `suggererCategorie` retrouvera plus tard.
  tiersNormalise: string
  // Le libellé montré au cabinet : la graphie la plus COURTE du groupe. Les variantes d'un même
  // fournisseur ne diffèrent que par le bruit que l'OCR a collé autour du nom, donc la plus courte
  // est la plus propre — « Transmedical » plutôt que « Transmedical et soigner redevient ».
  libelle: string
  // Les autres graphies rencontrées pour ce même fournisseur, s'il y en a. Affichées pour que le
  // cabinet voie ce qui a été regroupé et puisse contester le regroupement.
  variantes: string[]
  // Faux quand rien dans le nom n'identifie un fournisseur (« CARTE BANCAIRE », « m sa ») : le
  // groupe ne contient alors que les pièces portant exactement ce libellé, et mérite un regard.
  fournisseurIdentifiable: boolean
  pieceIds: string[]
  // Montant cumulé, pour trancher en connaissance de cause : une ligne à 5 000 € mérite plus
  // d'attention qu'une à 12 €. Null si aucune pièce du groupe n'a de montant lu.
  totalTtc: number | null
  categorieProposee: string | null
  origine: OrigineSuggestion
}

// Regroupe les pièces sans catégorie par tiers, avec la proposition et son origine.
//
// Les pièces sans tiers exploitable sont écartées : elles n'ont rien sur quoi grouper, et les
// rassembler sous un faux groupe « (sans tiers) » ferait appliquer une même catégorie à des pièces
// qui n'ont rien à voir entre elles. Elles restent à traiter pièce par pièce — l'appelant le dit.
export function grouperParTiers(
  pieces: Piece[],
  categories: Categorie[],
  reglesDossier: TiersCategorie[],
  reglesCabinet: TiersCategorieCabinet[],
): GroupeTiers[] {
  const groupes = new Map<string, GroupeTiers>()

  for (const piece of pieces) {
    if (piece.categorie_id) continue
    if (!piece.tiers || !piece.tiers.trim()) continue

    // Regroupement sur l'identité du fournisseur plutôt que sur le nom exact : c'est ce qui réunit
    // les graphies produites par l'OCR pour un même fournisseur. À défaut d'identité lisible, on
    // retombe sur le nom complet — le groupe ne réunira que des pièces au libellé identique, ce qui
    // est le comportement prudent : mieux vaut deux arbitrages qu'un regroupement faux.
    const identite = cleFournisseur(piece.tiers)
    const cle = identite ?? normalizeTiers(piece.tiers)
    const libelle = piece.tiers.trim()

    let groupe = groupes.get(cle)
    if (!groupe) {
      const parRegle = suggererCategorie(piece.tiers, reglesDossier, reglesCabinet)
      const parMotCle = parRegle ? null : categorieParMotCle(piece.tiers, categories)
      groupe = {
        tiersNormalise: cle,
        libelle,
        variantes: [],
        fournisseurIdentifiable: identite !== null,
        pieceIds: [],
        totalTtc: null,
        categorieProposee: parRegle ?? parMotCle,
        origine: parRegle ? 'regle' : parMotCle ? 'motcle' : 'aucune',
      }
      groupes.set(cle, groupe)
    } else if (libelle !== groupe.libelle && !groupe.variantes.includes(libelle)) {
      // La plus courte graphie devient le libellé ; l'autre rejoint les variantes. Comparer les
      // longueurs à chaque rencontre évite de dépendre de l'ordre des pièces.
      if (libelle.length < groupe.libelle.length) {
        groupe.variantes.push(groupe.libelle)
        groupe.libelle = libelle
      } else {
        groupe.variantes.push(libelle)
      }
    }
    groupe.pieceIds.push(piece.id)
    if (piece.montant_ttc != null) groupe.totalTtc = (groupe.totalTtc ?? 0) + piece.montant_ttc
  }

  // Le plus gros volume d'abord : c'est là que le temps gagné est le plus grand, et ça met les
  // fournisseurs récurrents — ceux dont la règle servira le plus longtemps — en haut de l'écran.
  return [...groupes.values()].sort(
    (a, b) => b.pieceIds.length - a.pieceIds.length || Math.abs(b.totalTtc ?? 0) - Math.abs(a.totalTtc ?? 0),
  )
}

// LA PHRASE EN TÊTE DE « CATÉGORISER PAR FOURNISSEUR » (18/12/2026, la démonstration rejouée sur sa réplique) : elle disait
// « Chaque ligne est pré-remplie » au-dessus de six fournisseurs tous « À choisir » — une promesse que l'écran ne tient pas sous les
// yeux de qui le regarde. Elle dit ce que les groupes proposent vraiment : tous, aucun, ou une partie.
export function phraseDesPropositions(groupes: readonly Pick<GroupeTiers, 'categorieProposee'>[]): string {
  const suite = 'votre choix catégorise toutes ses pièces d’un coup et devient une règle pour les prochains imports.'
  const proposees = groupes.filter((g) => g.categorieProposee !== null).length
  if (proposees === groupes.length) return `Un choix par fournisseur au lieu d’un par pièce. Chaque ligne est pré-remplie ; ${suite}`
  if (proposees === 0) {
    return 'Un choix par fournisseur au lieu d’un par pièce. Aucune règle ni aucun mot du nom ne propose encore de catégorie pour '
      + `ces fournisseurs : chaque ligne est « À choisir » ; ${suite}`
  }
  return 'Un choix par fournisseur au lieu d’un par pièce. Les lignes qu’une règle ou un mot du nom reconnaît sont pré-remplies, les '
    + `autres sont « À choisir » ; ${suite}`
}

// Pièces sans catégorie ET sans tiers : hors de portée de cet écran, à compter pour le dire
// franchement plutôt que de les laisser disparaître du décompte.
export function piecesSansTiers(pieces: Piece[]): Piece[] {
  return pieces.filter((p) => !p.categorie_id && (!p.tiers || !p.tiers.trim()))
}
