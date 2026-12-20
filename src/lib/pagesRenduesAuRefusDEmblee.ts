// LA RÉSERVATION RENDUE D'UNE LECTURE QUE TEXTRACT REFUSE D'EMBLÉE (PAGES-Q3 (B), réponse du cabinet du 20/12/2026, contre la
// recommandation de la fiche, qui était d'attendre un essai réel lu dans la facturation d'AWS). La préparée 67
// (`pages_rendues_au_refus_d_emblee`, supabase/preparees/20261220151700_…) ajoute au compteur des pages lues à la réception (322) les
// pages rendues de chaque jour et `rendre_des_pages`, qu'extract-piece appelle SEULE, sous la clé du service, quand l'appel qui ouvre
// une lecture de la réception refuse le document lui-même. L'application n'en lit rien : ce module ne redit que les noms, les bornes,
// le plafond, les trois erreurs et le drapeau, pour que pagesRenduesAuRefusDEmblee.test.ts confronte la migration, son retour, son
// essai et la constante d'extract-piece à une seule source ; edgePagesRenduesAuRefusDEmblee.test.ts joue la fonction en HTTP, la
// constante baissée (servie) et levée.
//
// LE RISQUE QUE LA FICHE NOMMAIT, BORNÉ : aucune page publique d'AWS ne dit si un document refusé est facturé. Les pages rendues ne
// passent jamais le plafond ci-dessous par dossier et par jour de Paris : si un refus se facturait en entier, la dépense d'un dossier
// un jour ne ferait que doubler (le plafond des pages lues, plus un document, plus celui-ci), au lieu de redevenir celle de cent PDF.
//
// LE DRAPEAU, JUMEAU DE LA CONSTANTE D'EXTRACT-PIECE (le test les veut égaux), BAISSÉ tant que la migration n'est pas rangée dans
// l'export ; levé avec elle, dans le même commit, extract-piece redéployée depuis ce commit (receive-email ne change pas). Au retour,
// l'inverse : la constante rebaissée et extract-piece redéployée, puis le retour collé, avant celui de 322.

/** Vrai quand la migration est en base : le jumeau de la constante d'extract-piece. */
export const PAGES_RENDUES_AU_REFUS_D_EMBLEE_EN_BASE: boolean = false

/** Les pages rendues au plus, par dossier et par jour de Paris : le plafond des pages lues (322), soit trois PDF refusés. */
export const PLAFOND_DES_PAGES_RENDUES_PAR_JOUR = 10_000

/**
 * Les erreurs qui disent que Textract refuse le DOCUMENT dès l'appel qui ouvre la lecture (StartDocumentTextDetection,
 * DetectDocumentText) : la référence de l'API d'Amazon Textract, « Errors », HTTP 400. Toute autre erreur garde la réservation.
 */
export const REFUS_D_EMBLEE_DE_TEXTRACT = ['BadDocumentException', 'DocumentTooLargeException', 'UnsupportedDocumentException'] as const

export const COLONNE_DES_PAGES_RENDUES = 'pages_rendues' as const

export const FONCTION_DES_PAGES_RENDUES = 'rendre_des_pages' as const
