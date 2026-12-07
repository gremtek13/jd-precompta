// LA SORTIE D'UNE IMMOBILISATION, EN BASE (conception 63, § 5). La migration `sorties_d_immobilisations` (préparée le 04/12/2026,
// rangée dans l'export, supabase/schema/, avec son application en production) pose la table des
// sorties — une par bien —, sa policy du cabinet et sa garde : une sortie datée d'un exercice validé ne se pose, ne change ni
// ne se retire ; le bien est du dossier et a une nature ; la sortie suit l'acquisition et le cumul repris. Le calcul de la plus ou moins-value
// vit dans `lib/sortieDImmobilisation.ts`, pur ; ce module-ci ne tient que le drapeau et les mots de la garde, que l'écran
// redira avant le clic (le lot de l'écran, conception 63, § 6). Il n'importe rien : ni la base, ni le réseau, ni l'horloge
// (sortieDImmobilisationEnBase.test.ts confronte chaque mot au texte de la migration ; l'essai en base :
// supabase/essais/sortiesDImmobilisations.sql).

/**
 * Levé avec l'application de la migration en production (07/12/2026, le commit qui la range dans l'export) : l'écran lit et écrit
 * les sorties, les moteurs les comptent, la sauvegarde les lit. Baissé — l'état d'avant, que les fonctions qui prennent le drapeau
 * en paramètre rejouent —, aucun écran ne lit ni n'écrit une sortie, aucun moteur ne la compte, la sauvegarde ne la lit pas (la
 * lire avant la migration ferait échouer toute sauvegarde).
 */
export const SORTIE_D_IMMOBILISATION_PREVUE: boolean = true

/** Les refus de la garde `garder_sorties_d_immobilisations` (23514), mot pour mot ; `%` y tient la place de l'exercice figé. */
export const REFUS_DE_LA_GARDE_DES_SORTIES = {
  retireeFigee: '% : la sortie de ce bien ne se retire plus.',
  changeeFigee: '% : la sortie de ce bien ne change plus.',
  changementDeBien: "Une sortie ne change ni de dossier ni de bien : retirez-la, puis saisissez celle de l'autre bien.",
  poseeFigee: "% : un bien n'y sort plus du registre.",
  bienDAilleurs: "Ce bien n'est pas au registre de ce dossier.",
  // Le 06/12/2026 : `biens_sortis_figes` fige la nature d'un bien sorti, et l'écriture de la sortie en tire ses comptes ; l'écran le
  // dit avant le clic (`jugerLaSaisie`, lib/sortieDImmobilisationVue.ts), la garde le refuse pour tout auteur.
  sansNature: "Choisissez la nature de ce bien avant de le sortir du registre : c'est elle qui donne les comptes de l'écriture de sa sortie.",
  avantLAcquisition: "La sortie précède l'acquisition du bien.",
  avantLeCumulRepris: "La sortie n'est pas après le cumul repris du bien : il serait sorti avant la reprise du dossier.",
  deduitsDuCumulRepris: "La part déduite d'un cumul repris va de zéro au cumul repris du bien.",
  anneesSousBareme: "Les années sous le barème vont de l'acquisition à la sortie du bien, chacune une fois.",
} as const

/** La table de la migration : au plan de sauvegarde le drapeau levé seulement (`auPlanDesSortiesDImmobilisations`, lib/sauvegarde.ts). */
export const TABLES_DES_SORTIES_D_IMMOBILISATIONS = ['sorties_d_immobilisations'] as const

export type NatureDeLaSortieEnBase = 'cession' | 'mise_au_rebut' | 'retrait'

/** Une sortie telle que la base la garde (`sorties_d_immobilisations`), relue : les montants en euros (numeric(14, 2)). */
export interface SortieEnBase {
  id: string
  dossier_id: string
  immobilisation_id: string
  nature: NatureDeLaSortieEnBase
  date_sortie: string
  prix: number
  quote_part_numerateur: number
  quote_part_denominateur: number
  base_deductible: number | null
  annees_sous_bareme: number[]
  deduits_du_cumul_repris: number | null
  /** SORTIE2-Q1 (B) : le taux de l'exonération de l'article 151 septies retenue par le cabinet (les deux termes, ou aucun : non
   *  retenue). La 2035 l'applique aux plus-values nettes de l'exercice (`plusEtMoinsValuesPourLa2035`). */
  exoneration_numerateur: number | null
  exoneration_denominateur: number | null
  /** Tenue par la garde : la version qu'une correction retient (lib/versionLue.ts). */
  modifiee_le: string
}

/** Les colonnes lues, nommées : rien de plus que ce que l'écran et les moteurs demandent. */
export const COLONNES_DES_SORTIES =
  'id, dossier_id, immobilisation_id, nature, date_sortie, prix, quote_part_numerateur, quote_part_denominateur, base_deductible, '
  + 'annees_sous_bareme, deduits_du_cumul_repris, exoneration_numerateur, exoneration_denominateur, modifiee_le'

const NATURES: readonly string[] = ['cession', 'mise_au_rebut', 'retrait']

/** La contrainte `sorties_d_immobilisations_exoneration` : le dénominateur du taux partiel avant réduction, deux fois 36 000 € en
 *  centimes, au plus (BOI-BIC-PVMV-40-10-10-30, § 70). */
export const DENOMINATEUR_MAXIMAL_DE_L_EXONERATION = 7_200_000

/** Le taux retenu tel que la contrainte de la table le tient : les deux termes ou aucun, plus que rien et au plus le tout. */
export function exonerationValide(numerateur: unknown, denominateur: unknown): boolean {
  if (numerateur == null && denominateur == null) return true
  return Number.isSafeInteger(numerateur) && Number.isSafeInteger(denominateur) && (numerateur as number) > 0
    && (numerateur as number) <= (denominateur as number) && (denominateur as number) <= DENOMINATEUR_MAXIMAL_DE_L_EXONERATION
}
const estUnMontant = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0
// PostgREST rend un numeric en nombre ; une chaîne décimale exacte se relit aussi (un autre client, une restauration).
const montant = (v: unknown): number | undefined =>
  estUnMontant(v) ? v : typeof v === 'string' && /^\d+(\.\d{1,2})?$/.test(v) ? Number(v) : undefined

/** Une ligne relue telle que la base l'écrit, sinon nulle : un écran ne croit pas une forme qu'elle n'écrit pas. */
export function sortieDeLaLigne(l: unknown, dossierId: string): SortieEnBase | null {
  if (typeof l !== 'object' || l === null) return null
  const r = l as Record<string, unknown>
  const prix = montant(r.prix)
  const base = r.base_deductible == null ? null : montant(r.base_deductible)
  const deduits = r.deduits_du_cumul_repris == null ? null : montant(r.deduits_du_cumul_repris)
  const annees = r.annees_sous_bareme
  if (typeof r.id !== 'string' || r.id === '' || r.dossier_id !== dossierId || typeof r.immobilisation_id !== 'string'
    || typeof r.nature !== 'string' || !NATURES.includes(r.nature) || typeof r.date_sortie !== 'string'
    || !/^\d{4}-\d{2}-\d{2}$/.test(r.date_sortie) || prix === undefined || base === undefined || deduits === undefined
    || !Number.isSafeInteger(r.quote_part_numerateur) || !Number.isSafeInteger(r.quote_part_denominateur)
    || !Array.isArray(annees) || !annees.every((a) => Number.isSafeInteger(a)) || typeof r.modifiee_le !== 'string'
    || !exonerationValide(r.exoneration_numerateur, r.exoneration_denominateur)) {
    return null
  }
  return {
    id: r.id, dossier_id: dossierId, immobilisation_id: r.immobilisation_id, nature: r.nature as NatureDeLaSortieEnBase,
    date_sortie: r.date_sortie, prix, quote_part_numerateur: r.quote_part_numerateur as number,
    quote_part_denominateur: r.quote_part_denominateur as number, base_deductible: base, annees_sous_bareme: annees as number[],
    deduits_du_cumul_repris: deduits,
    exoneration_numerateur: r.exoneration_numerateur == null ? null : r.exoneration_numerateur as number,
    exoneration_denominateur: r.exoneration_denominateur == null ? null : r.exoneration_denominateur as number,
    modifiee_le: r.modifiee_le,
  }
}
