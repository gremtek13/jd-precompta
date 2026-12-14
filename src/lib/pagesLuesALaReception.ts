// LES PAGES LUES À LA RÉCEPTION PAR E-MAIL, COMPTÉES EN BASE (EXTRACT-PAGES-Q1 (B), tranchée par le cabinet le 14/12/2026 sur la
// recommandation). La migration `pages_lues_a_la_reception` (la préparée 53, appliquée par l'outil le 14/12/2026 sur l'accord du
// cabinet, EXTRACTPAGES-migration (A) : en production, 322, supabase/schema/20261214161447_…) pose le compteur des pages du jour par
// dossier, qu'extract-piece écrit SEULE sous la clé du service, pour les lectures que receive-email lui demande. L'application n'en
// lit rien : ce module ne redit que les noms, les bornes, le plafond et le drapeau, pour que pagesLuesALaReception.test.ts confronte
// la migration, son retour, son essai et les constantes des deux fonctions à une seule source ; edgePagesLuesALaReception.test.ts
// joue les deux fonctions en HTTP, les constantes levées et, tant que leur code existe, baissées.
//
// LE DRAPEAU, JUMEAU DES CONSTANTES D'EXTRACT-PIECE ET DE RECEIVE-EMAIL (le test les veut égaux), LEVÉ avec le rangement de la
// migration dans l'export. Les deux fonctions se redéploient depuis ce commit, receive-email D'ABORD (elle dit son dossier à
// extract-piece), puis extract-piece : levée devant une receive-email d'hier, extract-piece refuserait en 400 toute lecture de la
// réception, faute de dossier, et chaque pièce jointe se déposerait sans lecture — un bordereau photographié compris, qu'elle seule
// reconnaît (BOR6, troisième partie). Levé, chaque lecture de la réception RÉSERVE le pire de ses pages avant Textract (3 000 pour un
// PDF, une pour une image), sous le verrou de la ligne du jour du dossier, tant que le compte est sous le plafond ; au plafond, 429
// sous son code, rien chez AWS, et la pièce jointe se dépose sans lecture. Après Textract, le pire se RÈGLE aux pages rendues (un
// bloc `PAGE` par page) ; une lecture qui échoue ou s'abandonne garde son pire. Les pages lues un jour pour un dossier ne passent
// jamais le plafond plus le pire d'un document. Baissé (l'état d'avant, et celui du retour, qui se joue extract-piece rebaissée et
// redéployée d'abord, puis receive-email), la réception se borne en documents (cent par dossier et par jour de Paris, RECEP-Q1).

/** Vrai quand la migration est en base : le jumeau des constantes d'extract-piece et de receive-email. */
export const PAGES_LUES_A_LA_RECEPTION_EN_BASE: boolean = true

/**
 * Les pages que Textract lit au plus, par dossier et par jour de Paris, pour la réception par e-mail : la valeur que le cabinet a
 * retenue le 14/12/2026 (EXTRACTPAGES-Q2 (A)). Au pire, ce plafond plus un document de 3 000 pages, environ 19,50 $ par jour et par dossier au
 * prix de DetectDocumentText (1,50 $ les mille pages), contre 450 $ aujourd'hui ; trois PDF lus en même temps tiennent dessous.
 */
export const PLAFOND_DES_PAGES_PAR_JOUR = 10_000

/** Le pire d'un PDF, lu par la voie asynchrone : « a limit of 3,000 pages » (AWS, « Set quotas in Amazon Textract Core »). */
export const PAGES_AU_PIRE_D_UN_PDF = 3_000

/** Le pire d'une image (JPEG, PNG, TIFF), lue par la voie synchrone : une page. */
export const PAGES_AU_PIRE_D_UNE_IMAGE = 1

/** La borne que la migration pose sur le plafond. */
export const BORNE_DU_PLAFOND_DES_PAGES = 1_000_000

/** L'en-tête par lequel receive-email dit à extract-piece le dossier de la pièce jointe, sous la clé secrète seule. */
export const EN_TETE_DU_DOSSIER_DE_LA_RECEPTION = 'x-dossier-reception' as const

/** Le code du refus d'extract-piece au plafond (429). */
export const CODE_DU_PLAFOND_DES_PAGES = 'plafond_des_pages' as const

export const TABLE_DES_PAGES_DU_JOUR = 'pages_du_jour' as const

/** La table de la migration, au plan de sauvegarde derrière le drapeau (src/lib/sauvegarde.ts) : hors de l'export d'un dossier. */
export const TABLES_DES_PAGES_DU_JOUR = [TABLE_DES_PAGES_DU_JOUR] as const

export const FONCTIONS_DES_PAGES = { reserver: 'reserver_des_pages', regler: 'regler_des_pages' } as const
