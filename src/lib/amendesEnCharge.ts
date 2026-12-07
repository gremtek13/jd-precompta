import { mouvementsAffectes, natureDuCompte, type MouvementBancaire } from './affectationBanque'
import { formatDate, formatMoney } from './format'
import type { Categorie, ModeComptable, Piece, VentilationBancaire } from './types'
import { estFigee } from './validationExercice'
import { partsDesVentilations } from './ventilationBanque'

// UNE AMENDE CLASSÉE EN CHARGE (référentiel des règles, BNC-048 ; docs/referentiel/comparaison-1-bnc.txt, la liste « À produire
// d'abord » épuisée pour ce qui se fait sans migration, 04/12/2026 : la ligne « à la main » la plus utile à un infirmier ou un
// kinésithérapeute en tournée, que les avis de contravention atteignent).
//
// LA RÈGLE. « Les amendes pénales encourues par les contribuables ne constituent pas des dépenses déductibles »
// (BOI-BNC-BASE-40-10, § 100, version du 22/07/2026 : le paragraphe relu le 04/12/2026, par un résumé de la page qui en cite cette
// phrase ; le reste de la page non relu). Le référentiel ajoute les dépenses personnelles et de placement (BNC-048) ; elles ne se
// reconnaissent à aucun mot, et restent le jugement du cabinet.
//
// CE QUE L'APPLICATION FAIT. En trésorerie, la 2035 se calcule depuis les catégories : une amende payée du compte professionnel et
// classée sous une catégorie de charge (classe 6) se déduit, sans que rien ne le dise. Ce module ne change aucun calcul : il NOMME
// ce qui en porte la marque, pour que le cabinet la reclasse en virement personnel (au compte de l'exploitant). Une attention,
// jamais un préalable : un mot ne prouve rien, et le cabinet seul en juge.
//
// LA MARQUE : un mot entier, sans tenir compte de la casse ni des accents — « ANTAI » (l'agence qui émet les avis de contravention),
// « amende(s) », « contravention(s) » — dans le libellé du relevé d'un mouvement (jamais dit à l'écran), ou dans le tiers lu ou le
// nom du fichier d'une pièce (jamais dits non plus), ou dans le libellé d'un mouvement qui paie la pièce. Le forfait
// post-stationnement (« FPS », « post-stationnement ») se compte avec elles : MANQUE3-Q1 (B), décision du cabinet du 07/12/2026,
// contre la recommandation de le laisser hors de l'attention (une redevance d'occupation depuis 2018, dont il juge la déduction).
//
// CE QUI EST NOMMÉ : un mouvement AFFECTÉ à une catégorie de charge, ou VENTILÉ avec une part sur l'une d'elles (un par mouvement) ;
// une pièce validée qui compte, sous une catégorie de charge, ni immobilisée ni exemplaire d'une facture source (l'appelant les
// écarte). Rien d'un exercice validé (figé, aucun geste ne l'éteindrait), rien en engagement (la réintégration s'y fait hors des
// comptes, dans la liasse), et rien sur des ventilations lues en partie (une part non lue en cacherait une : l'appelant tait le point).

/** Les mots qui marquent une amende, en mots entiers ; le forfait post-stationnement compris (MANQUE3-Q1 (B)). */
const MARQUES_D_AMENDE = /\b(antai|amendes?|contraventions?|fps|post[\s-]?stationnement)\b/

/** Le texte ramené à la minuscule sans accents, le tiret bas lu comme un blanc (un nom de fichier « avis_contravention.pdf »). */
export function sansAccents(texte: string): string {
  return texte.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/_/g, ' ').toLowerCase()
}

/** Un texte porte-t-il la marque d'une amende, ou d'un forfait post-stationnement ? */
export function porteLaMarqueDUneAmende(texte: string | null | undefined): boolean {
  if (!texte) return false
  return MARQUES_D_AMENDE.test(sansAccents(texte))
}

export type PieceDeLAmende = Pick<Piece, 'id' | 'date_piece' | 'tiers' | 'nom_fichier' | 'categorie_id' | 'montant_ttc'>

/** Une amende classée en charge : un mouvement ou une pièce, sa date, son montant (positif), sa catégorie. */
export interface AmendeEnCharge {
  sorte: 'mouvement' | 'piece'
  id: string
  date: string | null
  montant: number | null
  categorie: string
}

/** Les entrées d'un relevé de charges marquées : celles des amendes, et celles des assurances-vie (lib/assurancesVieEnCharge.ts). */
export interface EntreesDesChargesMarquees {
  mode: ModeComptable
  lignes: readonly MouvementBancaire[]
  ventilations: readonly VentilationBancaire[]
  categories: readonly Categorie[]
  // Les pièces validées QUI COMPTENT, hors des biens immobilisés : l'appelant les choisit. Sans valeur par défaut.
  pieces: readonly PieceDeLAmende[]
  // L'assujettissement ne décide de rien ici ; les fonctions des parts l'exigent.
  assujettiTva: boolean
  frontiere: string | null
}

/** Les amendes classées en charge, triées par date (sans date en fin), puis par identifiant. */
export function amendesEnCharge(entrees: EntreesDesChargesMarquees): AmendeEnCharge[] {
  return chargesMarquees(entrees, porteLaMarqueDUneAmende)
}

/** Les charges dont un texte porte une marque (`porteLaMarque`), par la règle ci-dessus : un mouvement affecté ou ventilé sous une
 *  catégorie de charge, ou une pièce qui compte sous l'une d'elles (son tiers, son nom de fichier, ou le libellé d'un mouvement qui
 *  la paie) ; rien en engagement ni dans un exercice validé. Triées par date (sans date en fin), puis par identifiant. */
export function chargesMarquees(entrees: EntreesDesChargesMarquees, porteLaMarque: (texte: string | null | undefined) => boolean): AmendeEnCharge[] {
  if (entrees.mode !== 'tresorerie') return []
  const trouvees = new Map<string, AmendeEnCharge>()
  const parts = [
    ...mouvementsAffectes(entrees.lignes, entrees.categories, entrees.assujettiTva),
    ...partsDesVentilations(entrees.lignes, entrees.ventilations, entrees.categories, entrees.assujettiTva),
  ]
  for (const p of parts) {
    if (p.nature !== 'depense' || estFigee(p.ligne.date, entrees.frontiere)) continue
    const cle = `mouvement:${p.ligne.id}`
    if (trouvees.has(cle) || !porteLaMarque(p.ligne.libelle) && !porteLaMarque(p.ligne.libelle_brut)) continue
    trouvees.set(cle, { sorte: 'mouvement', id: p.ligne.id, date: p.ligne.date, montant: Math.abs(p.ligne.montant), categorie: p.categorie.libelle })
  }
  const parId = new Map(entrees.categories.map((c) => [c.id, c]))
  const payeesParUnMouvementMarque = new Set<string>()
  for (const l of entrees.lignes) {
    if (l.piece_id && (porteLaMarque(l.libelle) || porteLaMarque(l.libelle_brut))) payeesParUnMouvementMarque.add(l.piece_id)
  }
  for (const piece of entrees.pieces) {
    const categorie = piece.categorie_id ? parId.get(piece.categorie_id) : undefined
    if (!categorie || natureDuCompte(categorie.compte_comptable) !== 'depense') continue
    if (piece.date_piece !== null && estFigee(piece.date_piece, entrees.frontiere)) continue
    const marquee = porteLaMarque(piece.tiers) || porteLaMarque(piece.nom_fichier) || payeesParUnMouvementMarque.has(piece.id)
    if (!marquee) continue
    trouvees.set(`piece:${piece.id}`, {
      sorte: 'piece', id: piece.id, date: piece.date_piece,
      montant: piece.montant_ttc === null ? null : Math.abs(piece.montant_ttc), categorie: categorie.libelle,
    })
  }
  return [...trouvees.values()].sort((a, b) => {
    if (a.date !== b.date) return a.date === null ? 1 : b.date === null ? -1 : a.date < b.date ? -1 : 1
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
}

// ── Les mots de la Vue d'ensemble ──────────────────────────────────────────────────────────────────────────────────────

/** Le libellé du point, en gabarit (lib/pluriel.ts). */
export const LIBELLE_AMENDES_EN_CHARGE =
  'amende[s] probable[s] classée[s] en charge — une amende pénale n’est pas déductible'

/** Combien d'amendes le détail nomme une à une. */
export const AMENDES_NOMMEES = 5

/** L'onglet où le geste commence : Banque dès qu'un mouvement est nommé, sinon les pièces. */
export function cibleDesAmendes(amendes: readonly AmendeEnCharge[]): 'banque' | 'pieces' {
  return amendes.some((a) => a.sorte === 'mouvement') ? 'banque' : 'pieces'
}

/** La ligne sous le libellé : la règle, le geste, et les premières, sans libellé de banque, tiers ni nom de fichier. */
export function detailDesAmendesEnCharge(amendes: readonly AmendeEnCharge[]): string | undefined {
  if (amendes.length === 0) return undefined
  const nommees = amendes.slice(0, AMENDES_NOMMEES).map((a) => {
    const quoi = a.sorte === 'mouvement' ? 'le mouvement' : 'la pièce'
    const quand = a.date === null ? 'sans date' : `du ${formatDate(a.date)}`
    const combien = a.montant === null ? 'montant non lu' : formatMoney(a.montant)
    return `${quoi} ${quand} (${combien}, catégorie « ${a.categorie} »)`
  })
  const reste = amendes.length - nommees.length
  return 'Les amendes pénales ne sont pas déductibles (BOI-BNC-BASE-40-10, § 100) ; un avis de contravention payé du compte '
    + 'professionnel se classe en virement personnel, au compte de l’exploitant, et non sous une catégorie de charge. Un forfait '
    + 'post-stationnement est compté avec elles, sur votre décision du 07/12/2026. Vérifiez : '
    + `${nommees.join(' ; ')}${reste > 0 ? ` ; et ${reste} de plus` : ''}.`
}
