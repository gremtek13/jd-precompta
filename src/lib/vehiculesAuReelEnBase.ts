// LE VÉHICULE DE TOURISME AUX FRAIS RÉELS, EN BASE (conception 65, § 7). La migration `vehicules_au_reel`
// (supabase/schema/…_vehicules_au_reel.sql, préparée le 04/12/2026, appliquée avec la préparée 35 le jour de la levée — la
// préparée 28 ; VEHPLAF7-migration (A), 08/12/2026) pose la
// table des véhicules aux frais réels — une ligne par véhicule et par année, un bien du registre ou un véhicule loué —, sa policy
// du cabinet et sa garde : la ligne d'une année validée ou figée ne se pose, ne change ni ne se retire ; le bien est du dossier et
// acquis au plus tard dans l'année ; une année tenue au barème kilométrique se refuse. Le plafond de l'art. 39, 4 et les parts
// se calculent dans `lib/plafondDuVehicule.ts`, pur ; ce module-ci ne tient que le drapeau et les mots de la garde, que l'écran
// redira avant le clic (le lot de l'écran, conception 65, § 8). Il n'importe rien : ni la base, ni le réseau, ni l'horloge
// (vehiculesAuReelEnBase.test.ts confronte chaque mot au texte de la migration et de l'essai ; l'essai en base :
// supabase/essais/vehiculesAuReel.sql).

/**
 * Levé avec les deux migrations (VEHPLAF7-migration (A), 08/12/2026 : `vehicules_au_reel`, la préparée 28, puis
 * `bareme_hors_des_vehicules_au_reel`, la 35, le refus inverse sur `vehicules`) : la section de la carte Véhicules
 * (`VehiculesAuReel.tsx`), sa lecture, la table au plan de sauvegarde (son bloc dans supabase/essais/restauration.sql), et la 2035
 * qui reçoit les véhicules lus — CC, `vehicules-au-reel-a-reprendre` qui retient la validation (lib/vehiculesAuReelDesMoteurs.ts).
 * Baissé, rien ne les lisait (les lire avant la migration ferait échouer toute sauvegarde) et la 2035 ne recevait que leur absence
 * (`VEHICULES_AU_REEL_ABSENTS`) : l'état que rejouent les fonctions qui prennent le drapeau en paramètre. Aucun appelant de la 2035
 * ne passe l'absence en dur (vehiculesAuReelAppelants.test.ts).
 */
export const VEHICULES_AU_REEL_PREVUS = true

/** Les refus de la garde `garder_vehicules_au_reel` (23514), mot pour mot ; `%` y tient la place de l'exercice figé. */
export const REFUS_DE_LA_GARDE_DES_VEHICULES_AU_REEL = {
  retireeFigee: '% : le véhicule aux frais réels de cette année ne se retire plus.',
  changeeFigee: '% : le véhicule aux frais réels de cette année ne change plus.',
  changementDeVehicule: "Une ligne ne change ni de dossier ni de véhicule : retirez-la, puis saisissez celle de l'autre véhicule.",
  poseeFigee: "% : un véhicule n'y passe plus aux frais réels.",
  bienDAilleurs: "Ce bien n'est pas au registre de ce dossier.",
  avantLAcquisition: "L'année précède l'acquisition du véhicule.",
  anneeAuBareme: "Le dossier tient cette année au barème kilométrique (cadre 7 de la 2035), qui vaut pour tous ses véhicules : aucun n'y est aux frais réels.",
} as const

/** Les contraintes de ligne de la table, que l'écran nommera avant le clic (chacune éprouvée par l'essai sous son nom). */
export const CONTRAINTES_DES_VEHICULES_AU_REEL = [
  'vehicules_au_reel_annee', 'vehicules_au_reel_bien_ou_location', 'vehicules_au_reel_co2', 'vehicules_au_reel_genre',
  'vehicules_au_reel_libelle', 'vehicules_au_reel_location', 'vehicules_au_reel_location_dans_l_annee', 'vehicules_au_reel_loyer',
  'vehicules_au_reel_loyers', 'vehicules_au_reel_norme', 'vehicules_au_reel_norme_et_immatriculation', 'vehicules_au_reel_part_pro',
  'vehicules_au_reel_un_bien_par_annee', 'vehicules_au_reel_une_location_par_annee',
] as const

/** Le libellé d'un véhicule loué : 80 caractères au plus, sur une ligne, sans espace en tête ni en fin (`vehicules_au_reel_libelle`). */
export const LONGUEUR_MAXIMALE_DU_LIBELLE = 80

/** La table de la migration : au plan de sauvegarde le drapeau levé seulement, avec l'écran (conception 65, § 8). */
export const TABLES_DES_VEHICULES_AU_REEL = ['vehicules_au_reel'] as const

/** Le refus inverse que la préparée 35 (`bareme_hors_des_vehicules_au_reel`, VEHPLAF-Q7 (A), 07/12/2026) pose sur `vehicules` :
 *  des kilomètres au cadre 7 d'une année qui tient un véhicule aux frais réels. Mot pour mot, apostrophe droite comprise, confronté
 *  au texte de la préparée (vehiculesAuReelEnBase.test.ts). */
export const REFUS_DU_BAREME_SOUS_LES_FRAIS_REELS = 'Le dossier tient cette année un véhicule aux frais réels, ce qui exclut le '
  + 'barème kilométrique pour tous ses véhicules (cadre 7 de la 2035) : retirez-le des frais réels avant d\'y saisir des kilomètres.'
