import { sansAccents } from './amendesEnCharge'
import { formatDate, formatMoney } from './format'
import type { Categorie, Piece, StatutTva } from './types'
import { estFigee } from './validationExercice'

// LA TVA D'UNE DÉPENSE EXCLUE DU DROIT À DÉDUCTION, DANS UN DOSSIER REDEVABLE (TVACMP-Q3 (B), décision du cabinet du 08/12/2026 :
// « une attention de la Vue d'ensemble sur les catégories et les mots concernés, sans changer la CA3 » ;
// docs/referentiel/comparaison-3-tva.txt, rang 5).
//
// LA RÈGLE (CGI, annexe II, art. 206, IV-2 ; BOI-TVA-DED-30-30, version du 17/06/2026, relu le 09/12/2026 pour son plan, et ses
// sections relues ci-dessous). N'ouvrent pas droit à déduction : les dépenses de logement (section 1, BOI-TVA-DED-30-30-10, non
// rouverte) ; les véhicules ou engins conçus pour transporter des personnes ou à usage mixte (section 2, BOI-TVA-DED-30-30-20,
// art. 206, IV-2-6°) et les services qui leur sont afférents (section 7, BOI-TVA-DED-30-30-70, non rouverte) ; les transports de
// personnes et leurs opérations accessoires (section 3, BOI-TVA-DED-30-30-30, art. 206, IV-2-5°) ; les biens cédés sans
// rémunération ou moyennant une rémunération très inférieure à leur prix — les cadeaux —, sauf ceux de très faible valeur, dont
// la valeur unitaire n'excède pas le montant fixé par l'art. 28-00 A de l'annexe IV, toutes taxes comprises, par bénéficiaire et
// par an (section 5, BOI-TVA-DED-30-30-50, version du 26/03/2013, § 1, § 80, § 90 ; ce montant n'a pas été relu et ne se cite
// pas ici). Le carburant d'un véhicule exclu ne se déduit qu'à 80 %, gazole comme essence (CGI, art. 298, 4, 1° a et b ;
// BOI-TVA-DED-30-30-40, version du 24/02/2021, § 120 et § 150). L'annexe II n'a pas été rouverte sur Légifrance (refusé à cet
// environnement) : ses numéros sont ceux que le BOFiP cite.
//
// CE QUE L'APPLICATION FAIT. La CA3 (lib/declarationTva.ts) déduit toute la TVA lue sur une pièce de dépense, et le dit
// (« CE QUE CE CALCUL NE FAIT PAS ») ; TVACMP-Q3 (B) ne la change pas. Ce module NOMME les pièces dont la TVA tombe peut-être
// sous une exclusion, par leur catégorie ou par leurs mots : une attention, jamais un préalable, en mots neutres — un mot ne
// prouve rien (un utilitaire, un objet de faible valeur se déduisent), et le cabinet
// seul en juge.
//
// LA MARQUE : un mot entier, sans tenir compte de la casse ni des accents, dans le libellé de la catégorie de la pièce, dans son
// tiers lu, ou dans le nom de son fichier (le tiers et le nom du fichier ne sont jamais dits à l'écran). Cinq familles, chacune
// sous ses mots ; « hébergement » n'en est pas (l'hébergement d'un site web se déduit). Les marques de commerce (une enseigne de carburant, une compagnie) ne sont pas des mots de la liste : une
// enseigne vend aussi autre chose.
//
// CE QUI EST NOMMÉ : une pièce qui n'est pas une vente, validée et qui compte (l'appelant écarte les exemplaires d'une facture
// source ; un bien immobilisé reste, la TVA d'une voiture se déduisant sinon en ligne 19), qui porte une TVA lue non nulle, dans
// un dossier `redevable` ; rien d'un exercice validé (figé, aucun geste ne l'éteindrait). Muet hors du statut `redevable` : un
// dossier exonéré ou en franchise ne déduit rien.

export type FamilleExclue = 'vehicule' | 'carburant' | 'transport' | 'logement' | 'cadeau'

/** Les familles, dans l'ordre du détail, et leurs mots entiers (texte ramené à la minuscule sans accents). */
export const MOTS_DES_FAMILLES: readonly { famille: FamilleExclue; mots: RegExp }[] = [
  { famille: 'carburant', mots: /\b(carburants?|essence|gazole|gasoil|diesel|sp ?95|sp ?98)\b/ },
  { famille: 'vehicule', mots: /\b(voitures?|vehicules?|automobiles?|garages?|carrosseries?|vidanges?|pneus?|pneumatiques?)\b/ },
  { famille: 'transport', mots: /\b(sncf|tgv|ouigo|trains?|avions?|taxis?|vtc|billets?)\b/ },
  { famille: 'logement', mots: /\b(hotels?|logements?|nuitees?)\b/ },
  { famille: 'cadeau', mots: /\b(cadeaux?)\b/ },
]

/** Les familles dont un texte porte un mot, dans l'ordre de la liste. */
export function famillesDuTexte(texte: string | null | undefined): FamilleExclue[] {
  if (!texte) return []
  const t = sansAccents(texte)
  return MOTS_DES_FAMILLES.filter((f) => f.mots.test(t)).map((f) => f.famille)
}

export type PieceDeLExclusion = Pick<Piece, 'id' | 'date_piece' | 'type_piece' | 'categorie_id' | 'tiers' | 'nom_fichier' | 'montant_tva'>

export interface PieceAExclusionProbable {
  id: string
  date: string | null
  // La TVA lue sur la pièce, en centimes signés (un avoir en moins).
  tvaCentimes: number
  familles: FamilleExclue[]
  // Le libellé de la catégorie, nul sans catégorie.
  categorie: string | null
}

/** Les pièces dont la TVA est peut-être exclue du droit à déduction, triées par date (sans date en fin), puis par identifiant. */
export function piecesAExclusionProbable(entrees: {
  statut: StatutTva | null
  // Les pièces validées QUI COMPTENT, immobilisées comprises : l'appelant les choisit. Sans valeur par défaut.
  pieces: readonly PieceDeLExclusion[]
  categories: readonly Pick<Categorie, 'id' | 'libelle'>[]
  frontiere: string | null
}): PieceAExclusionProbable[] {
  if (entrees.statut !== 'redevable') return []
  const parId = new Map(entrees.categories.map((c) => [c.id, c]))
  const trouvees: PieceAExclusionProbable[] = []
  for (const p of entrees.pieces) {
    if (p.type_piece === 'vente') continue
    if (p.montant_tva === null || !Number.isFinite(p.montant_tva)) continue
    const tva = Math.round(p.montant_tva * 100)
    if (tva === 0) continue
    if (p.date_piece !== null && estFigee(p.date_piece, entrees.frontiere)) continue
    const categorie = p.categorie_id === null ? undefined : parId.get(p.categorie_id)
    const portees = new Set([
      ...famillesDuTexte(categorie?.libelle), ...famillesDuTexte(p.tiers), ...famillesDuTexte(p.nom_fichier),
    ])
    if (portees.size === 0) continue
    trouvees.push({
      id: p.id, date: p.date_piece, tvaCentimes: tva, categorie: categorie?.libelle ?? null,
      familles: MOTS_DES_FAMILLES.map((f) => f.famille).filter((f) => portees.has(f)),
    })
  }
  return trouvees.sort((a, b) => {
    if (a.date !== b.date) return a.date === null ? 1 : b.date === null ? -1 : a.date < b.date ? -1 : 1
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
}

// ── Les mots de la Vue d'ensemble ──────────────────────────────────────────────────────────────────────────────────────

/** Le libellé du point, en gabarit (lib/pluriel.ts). */
export const LIBELLE_TVA_EXCLUE_DU_DROIT_A_DEDUCTION =
  'pièce[s] dont la TVA est peut-être exclue du droit à déduction — la CA3 préparée ici la déduit en entier'

/** Combien de pièces le détail nomme une à une. */
export const PIECES_A_EXCLUSION_NOMMEES = 5

const NOM_DE_LA_FAMILLE: Record<FamilleExclue, string> = {
  carburant: 'carburant',
  vehicule: 'véhicule',
  transport: 'transport de personnes',
  logement: 'logement',
  cadeau: 'cadeau',
}

/** La règle de chaque famille, avec sa source. */
const REGLE_DE_LA_FAMILLE: Record<FamilleExclue, string> = {
  carburant: 'le carburant d’un véhicule exclu ne se déduit qu’à 80 %, gazole comme essence (CGI, art. 298, 4, 1° ; '
    + 'BOI-TVA-DED-30-30-40, § 120 et § 150)',
  vehicule: 'un véhicule conçu pour transporter des personnes ou à usage mixte, et les services qui lui sont afférents, '
    + 'n’ouvrent pas droit à déduction (CGI, ann. II, art. 206, IV-2-6° ; BOI-TVA-DED-30-30-20 et -70)',
  transport: 'les transports de personnes n’ouvrent pas droit à déduction (CGI, ann. II, art. 206, IV-2-5° ; BOI-TVA-DED-30-30-30)',
  logement: 'les dépenses de logement n’ouvrent pas droit à déduction (CGI, ann. II, art. 206, IV-2 ; BOI-TVA-DED-30-30-10)',
  cadeau: 'un bien cédé sans rémunération n’ouvre droit à déduction que de très faible valeur, sous le montant de l’art. 28-00 A '
    + 'de l’annexe IV, toutes taxes comprises, par bénéficiaire et par an (BOI-TVA-DED-30-30-50, § 1, § 80 et § 90)',
}

/** La ligne sous le libellé : la règle des familles trouvées, puis les premières pièces, sans tiers ni nom de fichier. */
export function detailDesPiecesAExclusionProbable(pieces: readonly PieceAExclusionProbable[]): string | undefined {
  if (pieces.length === 0) return undefined
  const familles = MOTS_DES_FAMILLES.map((f) => f.famille).filter((f) => pieces.some((p) => p.familles.includes(f)))
  const regles = familles.map((f) => REGLE_DE_LA_FAMILLE[f])
  const nommees = pieces.slice(0, PIECES_A_EXCLUSION_NOMMEES).map((p) => {
    const quand = p.date === null ? 'sans date' : `du ${formatDate(p.date)}`
    const ou = p.categorie === null ? 'sans catégorie' : `catégorie « ${p.categorie} »`
    return `la pièce ${quand} (TVA de ${formatMoney(p.tvaCentimes / 100)}, ${ou}, ${p.familles.map((f) => NOM_DE_LA_FAMILLE[f]).join(', ')})`
  })
  const reste = pieces.length - nommees.length
  return `La CA3 préparée par l’application déduit toute la TVA lue sur ces pièces. Or ${regles.join(' ; ')}. Le rapprochement `
    + 'se fait sur des mots, qui ne prouvent rien : un véhicule utilitaire ou un objet de faible valeur se déduisent. La part '
    + `exclue se retire à la main de la CA3. Vérifiez : ${nommees.join(' ; ')}${reste > 0 ? ` ; et ${reste} de plus` : ''}.`
}
