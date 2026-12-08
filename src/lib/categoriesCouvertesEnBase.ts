// LES CATÉGORIES DU DOSSIER QUE COUVRENT LES 2 % DU MÉDECIN CONVENTIONNÉ DE SECTEUR I, EN BASE (conception 67, § 6, point 2 :
// l'étape MEDS3, « les frais couverts » ; MEDS1-Q9 (A), tranchée le 07/12/2026). La migration
// `categories_couvertes_par_les_2_pourcent` (supabase/schema/20261208052947_categories_couvertes_par_les_2_pourcent.sql, la
// préparée 36, en production depuis le 08/12/2026, 304, par l'outil sur COUV-migration (A)) pose la table où le cabinet
// marque « couvert par les 2 % » les catégories du DOSSIER qui rangent les frais que
// couvre la déduction forfaitaire de 2 % (BOI-BNC-SECT-40, § 120), dont l'inscription en charges vaut renoncement à l'option
// (§ 130) : la présence d'une ligne est la marque. Sa policy est celle du cabinet, sans branche client ; sa garde refuse une
// catégorie commune ou d'un autre dossier, et une ligne qui change de dossier ou de catégorie. Ce module ne tient que le drapeau,
// les mots de la garde, sa contrainte et le refus que l'écran redira avant le clic. Il n'importe rien : ni la base, ni le réseau,
// ni l'horloge (categoriesCouvertesEnBase.test.ts confronte chaque mot au texte de la migration et de l'essai ; l'essai en base :
// supabase/essais/categoriesCouvertesParLes2Pourcent.sql).

/**
 * Levé avec la migration (304, 08/12/2026), dans le commit qui range son fichier dans supabase/schema/ : il ouvre ce qui était
 * écrit derrière lui (07/12/2026) — la table au plan de sauvegarde (`auPlanDesCategoriesCouvertes`, son bloc dans
 * supabase/essais/restauration.sql), sa lecture (lib/categoriesCouvertesLecture.ts), la marque à l'écran sur les catégories de
 * dépense du dossier (pages/dossier/CategoriesCouvertes.tsx) et l'attention du renoncement (§ 130) dans la section, une dépense
 * datée de l'année sous une catégorie marquée, l'option choisie (lib/categoriesCouvertesVue.ts). Baissé, rien ne lisait ni
 * n'écrivait la table (la lire avant la migration aurait fait échouer toute sauvegarde) : l'état que rejouent les tests de la
 * lecture, du plan et de l'écran. La somme des frais couverts inscrits en charges, l'attention de la Vue d'ensemble et des
 * préalables, et DF dans la 2035 attendent MEDS4, qui attend la loi de finances pour 2026 promulguée (MEDS1-Q1 (A)).
 */
export const CATEGORIES_COUVERTES_PREVUES = true

/** La table de la migration : au plan de sauvegarde le drapeau levé seulement, avec la lecture. */
export const TABLES_DES_CATEGORIES_COUVERTES = ['categories_couvertes_par_les_2_pourcent'] as const

/** Les refus de la garde `garder_categories_couvertes_par_les_2_pourcent` (23514), mot pour mot. */
export const REFUS_DE_LA_GARDE_DES_CATEGORIES_COUVERTES = {
  categorieHorsDuDossier: "La marque « couvert par les 2 % » ne se pose que sur une catégorie du dossier : ni sur une catégorie commune à tous les cabinets, ni sur celle d'un autre dossier.",
  changementDeDossierOuDeCategorie: "La marque « couvert par les 2 % » ne passe ni à un autre dossier ni à une autre catégorie : retirez-la, puis posez celle de l'autre catégorie.",
} as const

/** La contrainte de ligne de la table, que l'écran nommera avant le clic (éprouvée par l'essai sous son nom). */
export const CONTRAINTES_DES_CATEGORIES_COUVERTES = ['categories_couvertes_par_les_2_pourcent_une_par_categorie'] as const

/** Ce que l'écran dit, avant le clic, à la place du refus de la contrainte d'unicité (que la base dit en anglais). */
export const REFUS_DEJA_MARQUEE = 'Cette catégorie porte déjà la marque « couvert par les 2 % ».'

/** Une catégorie telle que la base la lit : son identifiant, et son dossier — nul pour une catégorie commune à tous les cabinets. */
export interface CategorieLue {
  id: string
  dossier_id: string | null
}

/**
 * Le refus de la pose d'une marque, redit avant le clic, ou `null` : la règle de la garde (une catégorie du dossier, ni commune,
 * ni d'un autre dossier ; une catégorie que la lecture ne connaît pas se refuse comme la base la refuse), puis la contrainte
 * d'unicité. `marquees` : les catégories déjà marquées du dossier, lues EN ENTIER (une lecture partielle n'offre aucun geste).
 */
export function refusDeLaPose(dossierId: string, categorie: CategorieLue | undefined, marquees: ReadonlySet<string>): string | null {
  if (!categorie || categorie.dossier_id === null || categorie.dossier_id !== dossierId)
    return REFUS_DE_LA_GARDE_DES_CATEGORIES_COUVERTES.categorieHorsDuDossier
  if (marquees.has(categorie.id)) return REFUS_DEJA_MARQUEE
  return null
}
