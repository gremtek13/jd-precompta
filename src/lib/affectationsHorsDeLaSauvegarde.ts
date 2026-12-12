// LES AFFECTATIONS DES MEMBRES, HORS D'UNE SAUVEGARDE FAITE PAR UN MEMBRE DE L'ÉQUIPE (12/12/2026, sur le modèle de RESTAU-Q3).
//
// Constat sur une réplique : la policy `dossier_assignations_all` n'ouvre `dossier_assignations` qu'au chef du cabinet du dossier
// (`est_chef_du_cabinet`, qui comprend le super-administrateur ; supabase/schema/20260907171225_hierarchie_comptables.sql). Un
// membre de l'équipe qui télécharge la sauvegarde lit ZÉRO affectation, et la base lui annonce un compte exact de zéro : la
// vérification de complétude de l'export ne voit rien, et une restauration depuis ce fichier perd les affectations, sans un mot.
//
// Sans migration ni droit changé : l'auteur de la sauvegarde est dit par l'écran (le rôle connu d'`AuthContext`), jamais
// deviné d'un compte de lignes à zéro — un dossier sans membre affecté rend zéro au chef aussi. Une sauvegarde faite par un
// membre porte une marque dans son manifeste (`affectationsDesMembres`, un champ FACULTATIF : `VERSION_SAUVEGARDE` inchangée,
// un fichier d'avant se lit et se restaure comme hier), une ligne de plus dans « hors périmètre », et ne s'atteste pas comme
// complète (lib/sauvegardesTelechargees.ts, `raisonDeNePasAttester`). La restauration la dit avant d'écrire, sans refuser.

/** Qui télécharge la sauvegarde : le chef du cabinet du dossier ou le super-administrateur, qui lisent les affectations, ou
 *  un membre de l'équipe, qui ne les lit pas. */
export type AuteurDeLaSauvegarde = 'chef_ou_super_administrateur' | 'membre_de_l_equipe'

/** L'auteur, d'après le rôle qu'`AuthContext` connaît (`estChef` comprend déjà le super-administrateur ; les deux sont lus). */
export function auteurDeLaSauvegarde(role: { estChef: boolean; isSuperAdmin: boolean }): AuteurDeLaSauvegarde {
  return role.estChef || role.isSuperAdmin ? 'chef_ou_super_administrateur' : 'membre_de_l_equipe'
}

/** La marque du manifeste d'une sauvegarde qui ne porte pas les affectations. */
export type MarqueDesAffectations = 'non_portees'
export const AFFECTATIONS_NON_PORTEES: MarqueDesAffectations = 'non_portees'

/** Ce que l'export ajoute au manifeste : la marque pour un membre, rien pour le chef (le fichier reste celui d'hier). */
export function marqueDesAffectations(auteur: AuteurDeLaSauvegarde): { affectationsDesMembres?: MarqueDesAffectations } {
  return auteur === 'membre_de_l_equipe' ? { affectationsDesMembres: AFFECTATIONS_NON_PORTEES } : {}
}

/** Vrai quand le manifeste porte la marque ; un manifeste d'avant, ou fait par le chef, ne la porte pas. */
export function affectationsNonPortees(manifeste: { affectationsDesMembres?: unknown }): boolean {
  return manifeste.affectationsDesMembres === AFFECTATIONS_NON_PORTEES
}

/** La ligne « hors périmètre » du manifeste d'une sauvegarde faite par un membre. */
export const AFFECTATIONS_HORS_PERIMETRE =
  'Les affectations des membres de l’équipe à ce dossier (`dossier_assignations`) ne sont pas incluses : cette sauvegarde a été faite par un compte qui n’est pas chef du cabinet, et leur table ne s’ouvre qu’au chef (sa lecture a rendu zéro ligne). Après une restauration, le chef du cabinet les refait dans Équipe.'

/** Ce que la carte de la sauvegarde dit AVANT le clic à un membre de l'équipe (le cabinet se vouvoie). */
export const AVIS_AVANT_LA_SAUVEGARDE =
  'Vous n’êtes pas chef du cabinet : cette sauvegarde ne portera pas les affectations des membres de l’équipe à ce dossier, '
  + 'que seul le chef lit. Une restauration ne les reposera pas ; le chef les refait dans Équipe. Pour une sauvegarde complète, '
  + 'demandez-la au chef du cabinet.'

/** Ce que la carte dit sous le fichier téléchargé, quand il ne porte pas les affectations. */
export const AVIS_APRES_LA_SAUVEGARDE =
  'Cette sauvegarde ne porte pas les affectations des membres de l’équipe à ce dossier : elle a été faite par un compte qui '
  + 'n’est pas chef du cabinet. Une restauration ne les reposera pas ; le chef les refait dans Équipe.'

/** Ce que la restauration dit avant d'écrire, sans refuser, d'un fichier qui porte la marque. */
export const AVIS_A_LA_RESTAURATION =
  'Les affectations des membres ne seront pas restaurées : cette sauvegarde a été faite par un compte qui n’est pas chef du '
  + 'cabinet, et ne les porte pas. Le chef les refait dans Équipe.'
