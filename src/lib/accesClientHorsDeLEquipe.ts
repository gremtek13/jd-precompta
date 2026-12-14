// LE COMPTE D'UNE ÉQUIPE NE REÇOIT PAS D'ACCÈS CLIENT, EN BASE (ACCEQ, la migration n° 46, en production depuis le 14/12/2026,
// 315 : supabase/schema/20261214083443_acces_client_hors_de_l_equipe.sql ; son essai :
// supabase/essais/accesClientHorsDeLEquipe.sql). Pur : la règle de la garde `garder_acces_hors_de_l_equipe()`, redite pour
// qu'une Edge Function ou un écran qui écrit un accès la dise avant la base, et ses mots, confrontés au texte de la migration
// par accesClientHorsDeLEquipe.test.ts.
//
// La règle : un accès client INSÉRÉ, ou qui CHANGE de compte ou de dossier, se refuse (23514) quand son compte sert à l'équipe
// d'un cabinet (`cabinet_admins`, quel que soit le cabinet) ou à l'administration de l'application (`super_admins`) — pour tout
// auteur, sauf l'insertion faite sous la session d'un super-administrateur (la restauration, qui réinsère l'accès « dormant »
// d'un client entré dans l'équipe, 23Q2Q2-Q1). Une mise à jour qui ne touche ni au compte ni au dossier (les cases) passe.
// `create-client-access` refuse déjà ce compte en 409, sous une phrase qui commence par les mêmes mots, avant toute écriture.

/** Levé le 14/12/2026, dans le commit qui range la migration n° 46 dans l'export (en base depuis le même jour, 315). Rien ne
 *  s'en sert : la fonction refuse d'elle-même, et la base n'écrit qu'un refus de plus derrière elle. À baisser AVANT de coller
 *  son retour (supabase/preparees/retour/20261212143100_retour_acces_client_hors_de_l_equipe.sql). */
export const ACCES_CLIENT_HORS_DE_L_EQUIPE_PREVU = true

/** Les mots de la garde, à la lettre (sans les doubles apostrophes du texte SQL). */
export const REFUS_D_UN_COMPTE_D_EQUIPE =
  'Ce compte ne peut pas recevoir d\'accès client : il sert déjà à l\'équipe d\'un cabinet ou à l\'administration de l\'application.'

export interface EcritureDUnAcces {
  /** L'insertion d'un accès (`memberships`), ou sa mise à jour. */
  operation: 'insertion' | 'mise_a_jour'
  /** La mise à jour change-t-elle le compte (`user_id`) ou le dossier (`dossier_id`) de l'accès ? Sans objet à l'insertion. */
  changeDeCompteOuDeDossier: boolean
  /** L'écriture part-elle sous la session d'un super-administrateur (`is_super_admin()`) ? */
  sousLaSessionDUnSuperAdministrateur: boolean
  /** Le compte de l'accès a-t-il une ligne dans `cabinet_admins` ? */
  compteDUneEquipe: boolean
  /** Le compte de l'accès a-t-il une ligne dans `super_admins` ? */
  compteSuperAdministrateur: boolean
}

/** Le refus de la garde, ou null : dans l'ordre de la garde — la mise à jour qui ne change rien, puis l'insertion du
 *  super-administrateur, puis le compte. */
export function refusDeLAccesClient(e: EcritureDUnAcces): string | null {
  if (e.operation === 'mise_a_jour' && !e.changeDeCompteOuDeDossier) return null
  if (e.operation === 'insertion' && e.sousLaSessionDUnSuperAdministrateur) return null
  return e.compteDUneEquipe || e.compteSuperAdministrateur ? REFUS_D_UN_COMPTE_D_EQUIPE : null
}

/** Le refus de la base reconnu à son code ET à ses mots — jamais au seul code : `memberships` porte d'autres gardes en 23514
 *  (le dossier du cabinet, les droits « Ventes », « Caisse », « Dossier »). */
export function estLeRefusDUnCompteDEquipe(erreur: { code?: string | null; message?: string | null } | null | undefined): boolean {
  return !!erreur && erreur.code === '23514' && erreur.message === REFUS_D_UN_COMPTE_D_EQUIPE
}
