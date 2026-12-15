// L'ENTRÉE DANS L'ÉQUIPE RETIRE LES ACCÈS CLIENT DU COMPTE (ACCEQ-Q1 (A), tranchée par le cabinet le 14/12/2026) : la migration
// n° 48, collée par le cabinet le 15/12/2026, en production depuis (324 ;
// supabase/schema/20261214160000_acces_client_retires_a_l_entree_dans_l_equipe.sql ; son essai :
// supabase/essais/accesClientRetiresALEntreeDansLEquipe.sql). Elle renverse 23Q2Q2-Q1 (« ses accès restent en base », et
// « Retirer » de l'équipe lui rend son espace client) et 23Q2Q2Q1-Q1 (C) : un déclencheur sur `cabinet_admins` retire tous les
// accès client (`memberships`) du compte qui entre dans une équipe, dans la même transaction, pour tout auteur.
//
// Pur : la règle du déclencheur, redite pour l'écran, et les mots que l'écran et `create-team-member` disent sous le drapeau,
// confrontés à la migration et à la fonction par accesRetiresALEntreeDansLEquipe.test.ts.

/**
 * Levé avec la migration n° 48, en base depuis le 15/12/2026 (324) : la confirmation de l'entrée d'un client dans l'équipe dit
 * le retrait de ses accès, et non plus « ses accès restent » ; `create-team-member` se redéploie avec sa constante
 * `ACCES_RETIRES_A_L_ENTREE_EN_BASE` levée. Le retour de la migration le rebaisse d'abord, la constante avec lui : l'écran
 * dirait sinon un retrait que la base ne fait plus. Entre le collage et la mise en ligne de ce drapeau, l'écran disait encore
 * des accès qui restent — un temps à ne pas laisser s'étirer.
 */
export const ACCES_RETIRES_A_L_ENTREE_PREVU = true

/** Le nom de la migration, tel que ses fichiers le portent. */
export const NOM_DE_LA_MIGRATION_DES_ACCES_RETIRES = 'acces_client_retires_a_l_entree_dans_l_equipe'

/**
 * Ce que dit la confirmation de l'entrée, la migration en base, à la place de « ses accès restent… » (23Q2Q2-Q1). Vrai de la
 * base : le retrait vaut dans la transaction de l'entrée (la session ouverte du client ne lit plus rien) ; chaque retrait passe
 * par la trace de l'onglet Accès (« Droits changés », « Sans session » sous la clé du service) ; rien ne revient au retrait du
 * membre de l'équipe, et un accès se rouvre par l'onglet Accès (`create-client-access`, sa confirmation de 23-Q2). La
 * confirmation ne s'ouvre que pour le client d'un dossier de CE cabinet (un client d'un autre cabinet est refusé avant, 23Q2-Q2) :
 * « vos dossiers ».
 */
export const CE_QUI_EST_RETIRE_AU_CLIENT = "Ses accès client sont retirés dans le même geste, dans chacun de vos dossiers : ils "
  + "ne lui ouvrent plus rien, même dans une session déjà ouverte, et la liste « Droits changés » de l'onglet Accès garde chaque "
  + "retrait. La retirer plus tard de l'équipe ne les lui rend pas : chaque accès se rouvre depuis l'onglet Accès de son dossier."

/** La phrase du premier refus de `create-team-member` (409, marqueur `entreeAConfirmer`), selon que la base retire les accès. */
export function phraseDeLEntreeAConfirmer(accesRetires: boolean): string {
  return "Cette adresse est celle d'un client d'un dossier de ce cabinet : il n'entre dans l'équipe qu'après votre confirmation"
    + (accesRetires ? ", qui lui retirera ses accès client ; rien n'a été changé." : ", et rien n'a été changé.")
}

/** Une écriture de l'équipe (`cabinet_admins`) : une insertion, ou une mise à jour qui porte ou non la ligne sur un autre compte. */
export interface EcritureDeLEquipe {
  operation: 'insertion' | 'mise_a_jour'
  /** La mise à jour change-t-elle le compte (`user_id`) de la ligne ? Sans objet à l'insertion. */
  changeDeCompte: boolean
}

/** La règle du déclencheur : l'écriture retire-t-elle les accès client du compte de la ligne ? Le rôle changé, non. */
export function retireLesAccesClient(e: EcritureDeLEquipe): boolean {
  return e.operation === 'insertion' || e.changeDeCompte
}
