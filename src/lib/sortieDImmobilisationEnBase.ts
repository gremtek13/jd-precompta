// LA SORTIE D'UNE IMMOBILISATION, EN BASE (conception 63, § 5). La migration `sorties_d_immobilisations`
// (supabase/preparees/20261204220000_sorties_d_immobilisations.sql, PRÉPARÉE le 04/12/2026, pas appliquée) pose la table des
// sorties — une par bien —, sa policy du cabinet et sa garde : une sortie datée d'un exercice validé ne se pose, ne change ni
// ne se retire ; le bien est du dossier ; la sortie suit l'acquisition et le cumul repris. Le calcul de la plus ou moins-value
// vit dans `lib/sortieDImmobilisation.ts`, pur ; ce module-ci ne tient que le drapeau et les mots de la garde, que l'écran
// redira avant le clic (le lot de l'écran, conception 63, § 6). Il n'importe rien : ni la base, ni le réseau, ni l'horloge
// (sortieDImmobilisationEnBase.test.ts confronte chaque mot au texte de la migration ; l'essai en base :
// supabase/essais/sortiesDImmobilisations.sql).

/**
 * Baissé : aucun écran ne lit ni n'écrit une sortie, aucun moteur ne la compte, la sauvegarde ne la lit pas (la lire avant la
 * migration ferait échouer toute sauvegarde). Il se lève avec l'écran et le plan de sauvegarde, le jour du collage de la
 * migration ; le branchement dans la 2035 vient après (conception 63, § 6).
 */
export const SORTIE_D_IMMOBILISATION_PREVUE = false

/** Les refus de la garde `garder_sorties_d_immobilisations` (23514), mot pour mot ; `%` y tient la place de l'exercice figé. */
export const REFUS_DE_LA_GARDE_DES_SORTIES = {
  retireeFigee: '% : la sortie de ce bien ne se retire plus.',
  changeeFigee: '% : la sortie de ce bien ne change plus.',
  changementDeBien: "Une sortie ne change ni de dossier ni de bien : retirez-la, puis saisissez celle de l'autre bien.",
  poseeFigee: "% : un bien n'y sort plus du registre.",
  bienDAilleurs: "Ce bien n'est pas au registre de ce dossier.",
  avantLAcquisition: "La sortie précède l'acquisition du bien.",
  avantLeCumulRepris: "La sortie n'est pas après le cumul repris du bien : il serait sorti avant la reprise du dossier.",
  deduitsDuCumulRepris: "La part déduite d'un cumul repris va de zéro au cumul repris du bien.",
  anneesSousBareme: "Les années sous le barème vont de l'acquisition à la sortie du bien, chacune une fois.",
} as const
