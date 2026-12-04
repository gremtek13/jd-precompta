import { clePoste } from './cases2035'
import { formatDate, formatMoney } from './format'
import type { Categorie, Piece } from './types'
import { estFigee } from './validationExercice'

// UN ACHAT RANGÉ EN PETIT OUTILLAGE AU-DELÀ DE 500 € HORS TAXE (référentiel des règles, BNC-064, FRA-058, FRA-059, FRA-062,
// NOT-091 ; docs/referentiel/comparaison-4-immobilisations.txt, le premier point de « À produire d'abord » qui se ferme sans
// migration, 04/12/2026).
//
// LA RÈGLE. Le matériel, l'outillage, le mobilier de bureau et les logiciels « peuvent être portés directement en charges
// déductibles des recettes professionnelles […] lorsque leur prix unitaire hors taxe ne dépasse pas 500 € » (BOI-BNC-BASE-40-60-30,
// § 150, version en vigueur depuis le 12/09/2012, lue le 04/12/2026 ; § 160 : « à l'exception du matériel de transport » ; § 210 :
// les logiciels « d'une valeur unitaire n'excédant pas 500 € HT » ; § 200 : un bien fait d'éléments achetés à part se juge sur
// son prix global). Au-delà, le bien s'immobilise et s'amortit (BOI-BNC-BASE-40-10, § 140, référentiel BNC-049). La ligne 19 de
// la 2035-A, « Petit outillage (10) » (public/formulaires/2035-sd-2026.pdf), ne porte que ce qui reste sous le seuil (renvoi (10)
// de la notice 2035-NOT-SD 2026, cité par le référentiel, NOT-091 ; la notice n'a pas été rouverte ici).
//
// CE QUE L'APPLICATION FAISAIT. La carte « Candidates à l'immobilisation » (lib/candidatesImmobilisation.ts) PROPOSE tout achat de
// 500 € et plus, dans l'onglet Immobilisations seul ; rien ne disait, là où le cabinet relit le dossier, qu'un achat classé sous le
// poste « Petit outillage » — que la 2035 déduit d'un coup en BH — dépasse le seuil qui définit ce poste. Ce module ne change aucun
// calcul : il NOMME ces achats. Une attention, jamais un préalable : une pièce peut réunir plusieurs articles de moins de 500 €
// chacun, et le cabinet seul en juge.
//
// LE HORS TAXE. Le seuil est hors taxe, pour tout dossier : un praticien exonéré amortit le prix TVA comprise (`montantRetenu`), mais
// déduit d'un coup un article de 550 € TTC (458,33 € HT). Le hors taxe est `montant_ht` quand il est lu ; sinon le TTC moins la TVA
// quand les deux le sont ; sinon, le TTC seul ne prouve un hors taxe au-delà de 500 € qu'au-delà de 600 € (aucun taux français ne
// passe 20 % : HT ≥ TTC ÷ 1,2) — en deçà, la pièce se tait plutôt que d'accuser à tort. Les comparaisons se font en centimes.
//
// CE QUI EST NOMMÉ : une pièce d'ACHAT validée qui compte, hors des biens au registre et des exemplaires d'une facture source
// (l'appelant les écarte), dont la catégorie range la dépense sous le poste « Petit outillage », de montant positif (un avoir n'est
// pas un achat), et qui n'est pas d'un exercice validé (figé, aucun geste ne l'éteindrait). Les deux modèles comptables : la règle
// de l'actif et de la charge est la même.

/** Le seuil de la tolérance, en centimes hors taxe : « ne dépasse pas 500 € ». */
export const SEUIL_DU_PETIT_OUTILLAGE_CENTIMES = 50_000
/** Le TTC au-delà duquel le hors taxe dépasse sûrement le seuil, quel que soit le taux (20 % au plus). */
export const SEUIL_TTC_SANS_HORS_TAXE_CENTIMES = 60_000
/** Le poste de la 2035 que la règle vise (ligne 19, case BH). */
export const POSTE_DU_PETIT_OUTILLAGE = 'Petit outillage'

export type PieceDuPetitOutillage = Pick<Piece, 'id' | 'date_piece' | 'type_piece' | 'categorie_id' | 'montant_ht' | 'montant_tva' | 'montant_ttc'>

/** Un achat rangé en petit outillage au-delà du seuil : sa date, ce que l'on sait de son hors taxe, sa catégorie. */
export interface AchatAuDelaDuSeuil {
  id: string
  date: string | null
  // Le hors taxe lu ou déduit, en euros ; nul quand seul le TTC (au-delà de 600 €) le prouve au-delà du seuil.
  horsTaxe: number | null
  ttc: number | null
  categorie: string
}

function centimes(euros: number): number {
  return Math.round(euros * 100)
}

/** Le hors taxe de la pièce en centimes, lu ou déduit du TTC et de la TVA ; nul s'il ne se sait pas. */
export function horsTaxeEnCentimes(p: Pick<Piece, 'montant_ht' | 'montant_tva' | 'montant_ttc'>): number | null {
  if (p.montant_ht !== null && Number.isFinite(p.montant_ht)) return centimes(p.montant_ht)
  if (p.montant_ttc !== null && p.montant_tva !== null && Number.isFinite(p.montant_ttc) && Number.isFinite(p.montant_tva)) {
    return centimes(p.montant_ttc) - centimes(p.montant_tva)
  }
  return null
}

/** La pièce dépasse-t-elle sûrement le seuil hors taxe ? Un hors taxe inconnu ne le prouve que par un TTC au-delà de 600 €. */
export function depasseLeSeuil(p: Pick<Piece, 'montant_ht' | 'montant_tva' | 'montant_ttc'>): boolean {
  const ht = horsTaxeEnCentimes(p)
  if (ht !== null) return ht > SEUIL_DU_PETIT_OUTILLAGE_CENTIMES
  return p.montant_ttc !== null && Number.isFinite(p.montant_ttc) && centimes(p.montant_ttc) > SEUIL_TTC_SANS_HORS_TAXE_CENTIMES
}

/** Les achats rangés en petit outillage au-delà du seuil, triés par date (sans date en fin), puis par identifiant. */
export function petitOutillageAuDelaDuSeuil(entrees: {
  // Les pièces validées QUI COMPTENT, hors des biens au registre : l'appelant les choisit. Sans valeur par défaut.
  pieces: readonly PieceDuPetitOutillage[]
  categories: readonly Pick<Categorie, 'id' | 'libelle' | 'poste_2035'>[]
  frontiere: string | null
}): AchatAuDelaDuSeuil[] {
  const cleDuPoste = clePoste(POSTE_DU_PETIT_OUTILLAGE)
  const parId = new Map(entrees.categories.map((c) => [c.id, c]))
  const trouves: AchatAuDelaDuSeuil[] = []
  for (const p of entrees.pieces) {
    if (p.type_piece !== 'achat' || p.categorie_id === null) continue
    const categorie = parId.get(p.categorie_id)
    if (!categorie?.poste_2035 || clePoste(categorie.poste_2035) !== cleDuPoste) continue
    if (p.date_piece !== null && estFigee(p.date_piece, entrees.frontiere)) continue
    if (!depasseLeSeuil(p)) continue
    const ht = horsTaxeEnCentimes(p)
    trouves.push({
      id: p.id, date: p.date_piece, horsTaxe: ht === null ? null : ht / 100, ttc: p.montant_ttc, categorie: categorie.libelle,
    })
  }
  return trouves.sort((a, b) => {
    if (a.date !== b.date) return a.date === null ? 1 : b.date === null ? -1 : a.date < b.date ? -1 : 1
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
}

// ── Les mots de la Vue d'ensemble ──────────────────────────────────────────────────────────────────────────────────────

/** Le libellé du point, en gabarit (lib/pluriel.ts). */
export const LIBELLE_PETIT_OUTILLAGE_AU_DELA_DU_SEUIL =
  'achat[s] rangé[s] en petit outillage au-delà de 500 € hors taxe — un bien de plus de 500 € HT s’immobilise'

/** Combien d'achats le détail nomme un à un. */
export const ACHATS_NOMMES = 5

/** La ligne sous le libellé : la règle, le geste, et les premiers achats, sans tiers ni nom de fichier. */
export function detailDuPetitOutillageAuDelaDuSeuil(achats: readonly AchatAuDelaDuSeuil[]): string | undefined {
  if (achats.length === 0) return undefined
  const nommes = achats.slice(0, ACHATS_NOMMES).map((a) => {
    const quand = a.date === null ? 'sans date' : `du ${formatDate(a.date)}`
    const combien = a.horsTaxe !== null ? `${formatMoney(a.horsTaxe)} HT`
      : `${formatMoney(a.ttc)} TTC, hors taxe non lu`
    return `la pièce ${quand} (${combien}, catégorie « ${a.categorie} »)`
  })
  const reste = achats.length - nommes.length
  return 'Le petit outillage ne se déduit d’un coup que sous 500 € hors taxe par article (BOI-BNC-BASE-40-60-30, § 150 et § 210) ; '
    + 'au-delà, le bien s’inscrit au registre et s’amortit. Si un article de la pièce dépasse ce seuil, inscrivez-le parmi les '
    + `immobilisations ; si elle réunit plusieurs articles qui restent chacun dessous, rien n’est à faire. Vérifiez : ${nommes.join(' ; ')}`
    + `${reste > 0 ? ` ; et ${reste} de plus` : ''}.`
}
