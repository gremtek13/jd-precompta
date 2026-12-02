// LE PLAFOND DES LECTURES DIRECTES D'EXTRACT-PIECE (EDGE-Q1 (A)) ET LA RÉSERVATION D'UNE PIÈCE JOINTE REÇUE PAR RECEIVE-EMAIL
// (EDGE-Q2 (A)), tranchées par le cabinet sur la recommandation, préparées le 02/12/2026. La migration préparée
// `lectures_directes_et_receptions_reservees` (supabase/preparees/20261202160000_…) pose deux journaux que les deux fonctions
// écrivent SEULES, sous la clé du service, sans aucun droit aux rôles de l'API. L'application n'en lit rien : ce module ne redit
// que leurs noms, le plafond et les deux drapeaux, pour que lecturesDirectesEtReceptions.test.ts confronte la migration, son
// retour, son essai et les constantes des deux fonctions à une seule source. Le récit : HISTORIQUE.md, « 02/12/2026 — EDGE-Q1,
// EDGE-Q2 ET PATIENT-Q2 ».
//
// LES DRAPEAUX, JUMEAUX DES CONSTANTES DES FONCTIONS (le test les veut égaux), BAISSÉS tant que la migration n'est pas rangée
// dans l'export. Baissés, extract-piece lit sans compter, comme hier, et receive-email traite chaque pièce jointe sans la
// réserver, comme hier. Levés dans le commit qui range la migration, puis les deux fonctions redéployées depuis ce commit :
// extract-piece compte chaque lecture d'un COMPTE (jamais celle de receive-email, sous la clé secrète, qui a son plafond par
// dossier) et refuse en 429 au-delà du plafond du jour de Paris, en 503 quand le compteur ne répond pas, avant Textract ;
// receive-email réserve chaque pièce jointe avant de la télécharger, saute celle qu'une autre réception a prise (le rejeu de
// Resend rend 200 sans rien refaire) et l'achève quand son issue est finale — un dépôt échoué la laisse ouverte, et un rejeu
// plus tardif (celui que le cabinet demande à Resend pour une pièce jointe perdue) la reprend après quatre minutes.

/** Vrai quand la migration est en base : le jumeau de la constante d'extract-piece. */
export const PLAFOND_DES_LECTURES_DIRECTES_EN_BASE: boolean = false

/** Vrai quand la migration est en base : le jumeau de la constante de receive-email. */
export const RECEPTIONS_RESERVEES_EN_BASE: boolean = false

/** Les lectures directes d'un compte par jour de Paris (la constante d'extract-piece ; la migration la borne à 1..100000).
 *  Cinq cents : vingt fois ce qu'un dépôt d'une journée chargée demande à un praticien, assez bas pour qu'une boucle hors de
 *  l'écran coûte au plus quelques euros par jour au cabinet. Elle se change sans migration, dans la fonction et ici. */
export const PLAFOND_DES_LECTURES_DIRECTES_PAR_JOUR = 500

/** La borne que la table pose sur le compteur, et la fonction sur le plafond. */
export const BORNE_DU_PLAFOND = 100_000

/** Le délai après lequel une réservation que personne n'a achevée se reprend (le mur d'une fonction est à 150 s). */
export const MINUTES_AVANT_REPRISE = 4

export const TABLES_DES_LECTURES_ET_RECEPTIONS = ['lectures_directes_d_extract_piece', 'receptions_reservees'] as const

export const FONCTIONS_DES_LECTURES_ET_RECEPTIONS = {
  compter: 'compter_une_lecture_directe',
  reserver: 'reserver_une_reception',
  achever: 'achever_une_reception',
} as const

/** Le code du refus d'extract-piece au plafond (429) : `lib/lectureAuDepot.ts` le range avec les lectures ratées, la pièce se
 *  dépose sans texte, comme pour toute lecture refusée. */
export const CODE_DU_PLAFOND_DES_LECTURES = 'plafond' as const
