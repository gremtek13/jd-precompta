// LE BLANCHISSAGE À DOMICILE DU LINGE PROFESSIONNEL, ÉVALUÉ ET TRACÉ (référentiel BNC-067, rang 10 de « À produire d'abord »
// de docs/referentiel/comparaison-1-bnc.txt, 04/12/2026). Pur, sans réseau et sans import de `supabase.ts`.
//
// LA RÈGLE (docs/referentiel/regles-comptables-france.txt, BNC-067, sources citées : BOI-BNC-BASE-40-20 § 30 ;
// BOI-BNC-BASE-40-60-30 § 360 — lues par le référentiel, qui marque lui-même la règle « ( ?) », pas relues mot à mot ici) :
// les frais de blanchissage du linge professionnel se déduisent, y compris quand le linge est lavé au domicile, évalués alors
// d'après le tarif des blanchisseurs, avec une trace des calculs.
//
// CE QUE FAIT CE MODULE. Une dépense SANS pièce ni paiement du dossier : le praticien a lavé chez lui (son eau, son électricité,
// sa lessive, payées sur ses fonds personnels). Ce n'est pas une part retirée d'une pièce (conception 64, § 5, « le
// blanchissage non plus ») : c'est une évaluation AJOUTÉE. Elle entre par le seul chemin qui écrit une charge sans pièce ni
// mouvement, l'écriture libre de l'expert-comptable (lib/ecritureLibre.ts) : la charge au débit, sous le poste de la 2035,
// l'apport de l'exploitant au crédit (son compte, `compteDuDirigeant`) — et la TRACE DES CALCULS dans son motif, que la base
// garde avec l'écriture, que l'état des écritures libres imprime, et qui ne part jamais au FEC. Rien ne s'écrit d'ici : le
// module PROPOSE le formulaire de l'écriture libre, que le cabinet relit, corrige et passe sous ses refus et sa confirmation.
//
// Les mots ne nomment jamais un patient ni une banque : la désignation est celle d'un article de linge, saisie par le cabinet.
import { MOTIF_AU_PLUS, LIBELLE_AU_PLUS, type ModeComptableDeLEcriture } from './ecritureLibre'
import { LIGNE_VIDE, centimesDuMontant, type FormulaireDEcritureLibre } from './ecrituresLibresVue'

/** Le poste proposé : les « Autres frais divers de gestion » (ligne 30 de la 2035-A, case BM). Le cabinet le change dans le
 *  formulaire avant de passer l'écriture (BLANCH-Q1 : la ligne de la 2035 n'est pas relue mot à mot dans la notice). */
export const POSTE_DU_BLANCHISSAGE = 'Autres frais divers de gestion'
/** Les postes qui désignent la même ligne : une catégorie du dossier sous l'un d'eux donne son compte à la proposition. */
const POSTES_DE_LA_LIGNE: readonly string[] = ['Autres frais divers de gestion', 'Frais divers de gestion']

export const ARTICLES_AU_PLUS = 20
export const PIECES_PAR_SEMAINE_AU_PLUS = 999
export const SEMAINES_AU_PLUS = 53
export const SOURCE_AU_PLUS = 300
export const DESIGNATION_AU_PLUS = 80

/** Un article, tel que le cabinet le tape : la désignation (« Blouses »), le nombre de pièces lavées par semaine, le nombre de
 *  semaines d'exercice dans l'année, le prix unitaire du blanchisseur pour une pièce. */
export interface ArticleSaisi {
  designation: string
  piecesParSemaine: string
  semaines: string
  tarif: string
}

/** La saisie : l'exercice évalué, la source du tarif (le blanchisseur, la date du relevé de son tarif) et les articles. */
export interface SaisieDuBlanchissage {
  exercice: number
  sourceDuTarif: string
  articles: readonly ArticleSaisi[]
}

export const ARTICLE_VIDE: ArticleSaisi = { designation: '', piecesParSemaine: '', semaines: '', tarif: '' }

export function saisieVideDuBlanchissage(exercice: number): SaisieDuBlanchissage {
  return { exercice, sourceDuTarif: '', articles: [{ ...ARTICLE_VIDE }] }
}

/** Un article lu : entiers, centimes, et son montant. */
export interface ArticleLu {
  designation: string
  piecesParSemaine: number
  semaines: number
  tarifCentimes: number
  centimes: number
}

export interface RefusDuBlanchissage {
  cle: string
  message: string
  // Le rang (0, 1…) de l'article visé, s'il en vise un.
  article?: number
}

export const MOTS_DU_BLANCHISSAGE = {
  sourceAbsente: 'Dites d’après quel tarif de blanchisseur le linge est évalué (le blanchisseur et la date du relevé du tarif) : c’est la trace que la règle demande.',
  sourceTropLongue: `La source du tarif tient en ${SOURCE_AU_PLUS} caractères au plus.`,
  aucunArticle: 'Ajoutez au moins un article de linge.',
  tropDArticles: `Une évaluation compte ${ARTICLES_AU_PLUS} articles au plus.`,
  designation: 'Nommez l’article de linge (par exemple « Blouses »).',
  designationTropLongue: `La désignation d’un article tient en ${DESIGNATION_AU_PLUS} caractères au plus.`,
  pieces: `Le nombre de pièces lavées par semaine est un entier, de 1 à ${PIECES_PAR_SEMAINE_AU_PLUS}.`,
  semaines: `Le nombre de semaines d’exercice est un entier, de 1 à ${SEMAINES_AU_PLUS}.`,
  tarif: 'Le prix du blanchisseur pour une pièce se tape en euros, au centime, et n’est pas nul.',
  traceTropLongue: `La trace du calcul dépasserait les ${MOTIF_AU_PLUS} caractères du motif : réunissez des articles ou raccourcissez leurs désignations.`,
  exercice: 'Choisissez un exercice : l’évaluation porte sur une année.',
} as const

const ENTIER = /^\d{1,4}$/

function entierDans(saisi: string, max: number): number | null {
  const net = saisi.trim()
  if (!ENTIER.test(net)) return null
  const n = Number(net)
  return n >= 1 && n <= max ? n : null
}

/** L'article lu, ou nul s'il ne se lit pas (le refus le dit). */
export function articleLu(a: ArticleSaisi): ArticleLu | null {
  const designation = a.designation.trim()
  if (designation === '' || designation.length > DESIGNATION_AU_PLUS) return null
  const piecesParSemaine = entierDans(a.piecesParSemaine, PIECES_PAR_SEMAINE_AU_PLUS)
  const semaines = entierDans(a.semaines, SEMAINES_AU_PLUS)
  const tarifCentimes = centimesDuMontant(a.tarif)
  if (piecesParSemaine === null || semaines === null || !Number.isSafeInteger(tarifCentimes) || tarifCentimes <= 0) return null
  return { designation, piecesParSemaine, semaines, tarifCentimes, centimes: piecesParSemaine * semaines * tarifCentimes }
}

/** Les refus, dits avant le clic, dans l'ordre de la saisie. Une liste vide : la proposition peut se faire. */
export function refusDuBlanchissage(s: SaisieDuBlanchissage): RefusDuBlanchissage[] {
  const refus: RefusDuBlanchissage[] = []
  if (!Number.isSafeInteger(s.exercice) || s.exercice < 1900) refus.push({ cle: 'exercice', message: MOTS_DU_BLANCHISSAGE.exercice })
  const source = s.sourceDuTarif.trim()
  if (source === '') refus.push({ cle: 'sourceAbsente', message: MOTS_DU_BLANCHISSAGE.sourceAbsente })
  else if (source.length > SOURCE_AU_PLUS) refus.push({ cle: 'sourceTropLongue', message: MOTS_DU_BLANCHISSAGE.sourceTropLongue })
  if (s.articles.length === 0) refus.push({ cle: 'aucunArticle', message: MOTS_DU_BLANCHISSAGE.aucunArticle })
  if (s.articles.length > ARTICLES_AU_PLUS) refus.push({ cle: 'tropDArticles', message: MOTS_DU_BLANCHISSAGE.tropDArticles })
  s.articles.forEach((a, i) => {
    const designation = a.designation.trim()
    if (designation === '') refus.push({ cle: 'designation', message: MOTS_DU_BLANCHISSAGE.designation, article: i })
    else if (designation.length > DESIGNATION_AU_PLUS) refus.push({ cle: 'designationTropLongue', message: MOTS_DU_BLANCHISSAGE.designationTropLongue, article: i })
    if (entierDans(a.piecesParSemaine, PIECES_PAR_SEMAINE_AU_PLUS) === null) refus.push({ cle: 'pieces', message: MOTS_DU_BLANCHISSAGE.pieces, article: i })
    if (entierDans(a.semaines, SEMAINES_AU_PLUS) === null) refus.push({ cle: 'semaines', message: MOTS_DU_BLANCHISSAGE.semaines, article: i })
    const t = centimesDuMontant(a.tarif)
    if (!Number.isSafeInteger(t) || t <= 0) refus.push({ cle: 'tarif', message: MOTS_DU_BLANCHISSAGE.tarif, article: i })
  })
  if (refus.length === 0 && traceDuBlanchissage(s).length > MOTIF_AU_PLUS) {
    refus.push({ cle: 'traceTropLongue', message: MOTS_DU_BLANCHISSAGE.traceTropLongue })
  }
  return refus
}

/** Le total évalué, en centimes ; nul si un article ne se lit pas (rien ne se dit d'une saisie à moitié lue). */
export function totalDuBlanchissage(s: SaisieDuBlanchissage): number | null {
  if (s.articles.length === 0) return null
  let total = 0
  for (const a of s.articles) {
    const lu = articleLu(a)
    if (lu === null) return null
    total += lu.centimes
  }
  return total
}

/** Un montant de la trace : espaces ordinaires (le motif s'imprime dans le PDF de l'état, que l'espace fine du format
 *  français casserait), virgule, deux décimales. */
export function montantDeLaTrace(centimes: number): string {
  const euros = Math.floor(centimes / 100)
  const reste = String(centimes % 100).padStart(2, '0')
  const groupes = String(euros).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  return `${groupes},${reste} €`
}

/** La trace des calculs, qui devient le motif de l'écriture libre : la règle et sa source, le tarif retenu, chaque article
 *  (pièces par semaine × semaines × prix unitaire = montant), le total. Vide si un article ne se lit pas. */
export function traceDuBlanchissage(s: SaisieDuBlanchissage): string {
  const lus = s.articles.map(articleLu)
  if (lus.length === 0 || lus.some((a) => a === null)) return ''
  const articles = lus as ArticleLu[]
  const total = articles.reduce((t, a) => t + a.centimes, 0)
  return [
    `Blanchissage à domicile du linge professionnel, exercice ${s.exercice}, évalué d’après le tarif des blanchisseurs (BOI-BNC-BASE-40-20 § 30 ; BOI-BNC-BASE-40-60-30 § 360).`,
    `Tarif retenu : ${s.sourceDuTarif.trim()}.`,
    ...articles.map((a) =>
      `${a.designation} : ${a.piecesParSemaine} pièce${a.piecesParSemaine > 1 ? 's' : ''} par semaine × ${a.semaines} semaine${a.semaines > 1 ? 's' : ''} × ${montantDeLaTrace(a.tarifCentimes)} = ${montantDeLaTrace(a.centimes)}.`),
    `Total évalué : ${montantDeLaTrace(total)}.`,
  ].join('\n')
}

/** Le libellé de l'écriture, qui part au FEC : ni nom ni montant, l'exercice seul. */
export function libelleDuBlanchissage(exercice: number): string {
  return `Blanchissage à domicile ${exercice}`.slice(0, LIBELLE_AU_PLUS)
}

/** Le compte de la charge proposé : celui des catégories du dossier rangées sous la ligne des frais divers de gestion, s'il
 *  est UNIQUE et en classe 6 ; vide sinon — le cabinet le tape. */
export function compteProposeDuBlanchissage(
  categories: readonly { compte_comptable: string | null; poste_2035: string | null }[],
): string {
  const comptes = new Set(categories
    .filter((c) => c.poste_2035 != null && POSTES_DE_LA_LIGNE.includes(c.poste_2035) && c.compte_comptable != null && /^6\d{5,9}$/.test(c.compte_comptable))
    .map((c) => c.compte_comptable as string))
  return comptes.size === 1 ? [...comptes][0] : ''
}

/** Le formulaire de l'écriture libre proposé : daté du 31 décembre de l'exercice, la charge au débit (sous le poste en
 *  trésorerie), l'apport de l'exploitant au crédit, la trace pour motif. Nul tant que la saisie a un refus. */
export function formulaireDuBlanchissage(
  s: SaisieDuBlanchissage, mode: ModeComptableDeLEcriture, compteDeLaCharge: string, compteDeLExploitant: string,
): FormulaireDEcritureLibre | null {
  if (refusDuBlanchissage(s).length > 0) return null
  const total = totalDuBlanchissage(s)
  if (total === null || total <= 0) return null
  const montant = montantDuFormulaire(total)
  return {
    id: null, versionLue: null, date: `${s.exercice}-12-31`, libelle: libelleDuBlanchissage(s.exercice),
    motif: traceDuBlanchissage(s), avecExtourne: false, pieceCiteeId: null,
    lignes: [
      { ...LIGNE_VIDE, compte: compteDeLaCharge, sens: 'debit', montant, poste: mode === 'tresorerie' ? POSTE_DU_BLANCHISSAGE : '' },
      { ...LIGNE_VIDE, compte: compteDeLExploitant, sens: 'credit', montant },
    ],
  }
}

/** Le montant tel que le formulaire le lit (`centimesDuMontant`) : « 1234,56 », sans séparateur. */
function montantDuFormulaire(centimes: number): string {
  return `${Math.floor(centimes / 100)},${String(centimes % 100).padStart(2, '0')}`
}

/** Une écriture de l'exercice dont le libellé est déjà celui d'un blanchissage : la proposition le dit, sans rien refuser
 *  (une seconde évaluation de la même année doublerait la charge). */
export function blanchissageDejaPasse(
  ecritures: readonly { exercice: number; libelle: string }[], exercice: number,
): boolean {
  const libelle = libelleDuBlanchissage(exercice)
  return ecritures.some((e) => e.exercice === exercice && e.libelle.trim() === libelle)
}

export const AVIS_DU_BLANCHISSAGE_DEJA_PASSE =
  'Une écriture libre de cet exercice porte déjà ce libellé : une seconde évaluation compterait le blanchissage deux fois.'

export const AVIS_DE_LA_PROPOSITION =
  'Rien ne s’écrit d’ici : la proposition remplit le formulaire de l’écriture libre (la charge, l’apport de l’exploitant, la trace du calcul pour motif), que vous relisez avant de la passer. La trace reste au cabinet, imprimée par l’état des écritures libres, jamais au FEC.'
