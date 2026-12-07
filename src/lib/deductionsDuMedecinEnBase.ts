// LES DONNÉES DES DÉDUCTIONS DU MÉDECIN CONVENTIONNÉ DE SECTEUR I, EN BASE (conception 67, § 6, MEDS2). La migration
// `deductions_du_medecin` (supabase/schema/…_deductions_du_medecin.sql, préparée le 04/12/2026, appliquée le 07/12/2026 — la
// préparée 31 ; MEDS1-Q8 (A), MEDS2-migration (A) et MEDS2-Q1 à Q3 (A), MEDS2-Q4 (B), tranchées le 07/12/2026) pose la table où le cabinet déclare, par
// dossier et par exercice, les conditions des cases DF, DG et DH de la 2035-B : le secteur, la catégorie du barème du groupe III,
// l'option des 2 % et la date de sa saisie (tenue par la base), les honoraires conventionnels du relevé SNIR, le dépôt de la 2035.
// Sa policy est celle du cabinet, sans branche client ; sa garde fige la ligne d'une année validée ou figée. Les déductions se
// calculent dans `lib/deductionsDuMedecinConventionne.ts`, pur ; ce module-ci ne tient que le drapeau, les mots de la garde et
// les bornes de la table, que l'écran redira avant le clic (MEDS4). Il n'importe rien : ni la base, ni le réseau, ni l'horloge
// (deductionsDuMedecinEnBase.test.ts confronte chaque mot au texte de la migration et de l'essai, et chaque borne au module de
// calcul ; l'essai en base : supabase/essais/deductionsDuMedecin.sql).

/**
 * Levé avec la migration (MEDS2-migration (A), 07/12/2026) : la table au plan de sauvegarde (son bloc dans
 * supabase/essais/restauration.sql), sa lecture et la section de l'onglet Clôture (`DeductionsDuMedecin.tsx` : dire, modifier,
 * retirer ; DG et DH calculés par le module, DF jugé sans montant, MEDS3-Q2 (A)). Baissé, rien ne les lisait ni ne les écrivait
 * (les lire avant la migration ferait échouer toute sauvegarde) : l'état que rejouent les fonctions qui prennent le drapeau en
 * paramètre. Aucun moteur ne les compte : le branchement dans la 2035 (MEDS4, DF, DG et DH proposés dans ses saisies) attend la
 * lecture de la loi de finances pour 2026 promulguée (MEDS1-Q1 (A)), et l'avertissement de 2026 reste jusque-là
 * (`ANNEES_A_CONFIRMER`, lib/deductionsDuMedecinConventionne.ts).
 */
export const DEDUCTIONS_DU_MEDECIN_PREVUES = true

/** Les refus de la garde `garder_deductions_du_medecin` (23514), mot pour mot ; `%` y tient la place de l'exercice figé. */
export const REFUS_DE_LA_GARDE_DES_DEDUCTIONS_DU_MEDECIN = {
  retireeFigee: '% : les données des déductions du médecin de cette année ne se retirent plus.',
  changeeFigee: '% : les données des déductions du médecin de cette année ne changent plus.',
  changementDeDossierOuDAnnee: "Les données des déductions du médecin ne changent ni de dossier ni d'année : retirez-les, puis saisissez celles de l'autre dossier ou de l'autre année.",
  poseeFigee: "% : les données des déductions du médecin ne s'y saisissent plus.",
} as const

/** Les contraintes de ligne de la table, que l'écran nommera avant le clic (chacune éprouvée par l'essai sous son nom). */
export const CONTRAINTES_DES_DEDUCTIONS_DU_MEDECIN = [
  'deductions_du_medecin_annee', 'deductions_du_medecin_categorie', 'deductions_du_medecin_depot',
  'deductions_du_medecin_honoraires', 'deductions_du_medecin_secteur', 'deductions_du_medecin_un_par_exercice',
] as const

/**
 * Les valeurs que la table admet, colonne par colonne : celles du module de calcul (`Secteur`, `CategorieDuGroupeIII`,
 * `DepotDeLa2035`), ni plus ni moins — deductionsDuMedecinEnBase.test.ts les confronte au module et à la migration. Une colonne
 * nulle n'est pas encore dite : le module la refuse alors sous ses mots (« … manque »).
 */
export const VALEURS_DES_DEDUCTIONS_DU_MEDECIN = {
  secteur: ['secteur_1', 'secteur_2', 'non_conventionne'],
  categorie: ['omnipraticien', 'specialiste_medical', 'chirurgien', 'electroradiologiste_qualifie'],
  depot_de_la_2035: ['deposee_dans_le_delai', 'deposee_hors_delai', 'pas_encore_deposee'],
} as const

/**
 * L'année d'une ligne : au plus tôt la première que le module sait juger (avant 2023, la condition de non-cumul du § 160 sort du
 * module) ; au plus tard 2100, au-delà de la dernière qu'il juge, pour que l'option d'une année se dise a priori, en janvier (le
 * calcul la refuse alors sous ses mots).
 */
export const PREMIERE_ANNEE_EN_BASE = 2023
export const DERNIERE_ANNEE_EN_BASE = 2100

/** Les honoraires conventionnels de l'année, en centimes entiers : la borne de `saisies_2035_centimes`, où DG et DH iront. */
export const HONORAIRES_MAXIMUM_EN_CENTIMES = 999_999_999_999

/** La table de la migration : au plan de sauvegarde le drapeau levé seulement, avec la lecture (conception 67, § 6). */
export const TABLES_DES_DEDUCTIONS_DU_MEDECIN = ['deductions_du_medecin'] as const
