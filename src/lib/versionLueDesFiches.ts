// L'ENREGISTREMENT D'UN ARTICLE OU D'UN CONTACT REFUSÉ QUAND LA FICHE A CHANGÉ DEPUIS SA LECTURE (VERSART-Q1 (A), réponse du
// cabinet du 14/12/2026 : « la base refuse l'enregistrement quand la fiche a changé depuis sa lecture, et l'écran le dit »). La
// migration n° 47, préparée, pas appliquée : supabase/preparees/20261214150000_version_lue_des_articles_et_des_contacts.sql ; son
// essai : supabase/essais/versionLueDesArticlesEtDesContacts.sql. Pur : la clé que l'écran ajoute à la saisie d'une MODIFICATION
// (`version_lue`, la date de la dernière modification qu'il a lue, `modifie_le`), les mots des deux refus de la base, à la lettre,
// et la phrase que l'écran dit quand il a rouvert la fiche relue — confrontés au texte de la migration et à son essai par
// versionLueDesFiches.test.ts.
//
// La règle de la base : une modification qui porte la clé s'écrit si la version donnée est celle de la ligne (comparée en
// `timestamptz` : une même date sous une autre écriture passe), sinon 22023 « … a changé depuis sa lecture » ; une clé qui n'est
// ni nulle ni une date, 22023 aussi ; sans la clé, comme hier ; une création ne la lit pas. Les refus d'hier (l'accès, la fiche
// introuvable, retirée, effacée) passent avant elle. Les deux écritures (`articlesEcriture.ts`, `contactsEcriture.ts`) lèvent le
// message de la base tel quel : l'écran reconnaît le refus à ses mots, jamais au seul code, que d'autres refus partagent.

/** BAISSÉ : la migration n° 47 n'est pas en base. Il se lève dans le commit qui la range dans l'export, le jour de son application ;
 *  avec lui, chaque modification d'un article ou d'un contact (sa fenêtre, la fiche liée au dossier d'un client, le prix d'un
 *  article remis depuis une facture) donne la version qu'elle a lue. Avant la migration, rien ne casserait — la fonction
 *  d'aujourd'hui ignore une clé qu'elle ne lit pas —, mais l'écran promettrait un refus que la base ne dit pas encore. À rebaisser
 *  AVANT de jouer le retour (supabase/preparees/retour/20261214150100_retour_version_lue_des_articles_et_des_contacts.sql). */
export const VERSION_LUE_DES_FICHES_PREVUE = false

export type GenreDeFiche = 'article' | 'contact'

/** La saisie d'une modification, avec la version lue de sa fiche. */
export type AvecVersionLue<T> = T & { version_lue?: string | null }

/** Les deux refus de la base, à la lettre (sans les doubles apostrophes du texte SQL), sous le code 22023. */
export const REFUS_DE_LA_VERSION: Readonly<Record<GenreDeFiche, { readonly changee: string; readonly illisible: string }>> = {
  article: {
    changee: "Cet article a changé depuis sa lecture : le relire avant de l'enregistrer.",
    illisible: "La version lue d'un article se donne par la date de sa dernière modification.",
  },
  contact: {
    changee: "Ce contact a changé depuis sa lecture : le relire avant de l'enregistrer.",
    illisible: "La version lue d'un contact se donne par la date de sa dernière modification.",
  },
}

/**
 * La saisie qui part. Celle d'une MODIFICATION (`fiche` non nulle) porte la version que l'écran a lue de sa fiche — sa dernière
 * modification, nulle pour une fiche jamais modifiée —, quand `versionDonnee` est vrai (le drapeau, que l'appelant passe) ; une
 * création part telle quelle : la base ne lit pas la clé d'une création. Une fiche lue SANS sa version (`modifie_le` absent de
 * l'objet, une lecture qui ne l'a pas demandée — le type d'une fiche liée la dit facultative) n'en donne aucune : la dire nulle
 * affirmerait « jamais modifiée », et la base refuserait chaque nouvel essai d'une fiche modifiée, sans issue.
 */
export function avecLaVersionLue<T extends object>(
  saisie: T, fiche: { readonly modifie_le?: string | null } | null, versionDonnee: boolean,
): AvecVersionLue<T> {
  if (!versionDonnee || fiche == null || fiche.modifie_le === undefined) return saisie
  return { ...saisie, version_lue: fiche.modifie_le }
}

/** Le refus « … a changé depuis sa lecture » de la base, reconnu au mot près sur l'erreur que l'écriture a levée. */
export function estLaFicheChangee(erreur: unknown, genre: GenreDeFiche): boolean {
  const message = typeof erreur === 'string' ? erreur
    : erreur != null && typeof erreur === 'object' ? (erreur as { message?: unknown }).message : null
  return typeof message === 'string' && message === REFUS_DE_LA_VERSION[genre].changee
}

/**
 * Ce que l'écran dit après ce refus, la fenêtre rouverte sur la fiche relue (elle montre ce qui est enregistré, plus la saisie
 * refusée) : quelqu'un a écrit entre la lecture et l'enregistrement, la modification se reporte sur la fiche du jour. Le cabinet
 * se vouvoie, le client se tutoie (l'impératif seul, sans pronom). L'écran des clients nomme un contact « client ».
 */
export function phraseDeLaFicheRelue(genre: GenreDeFiche, espace: 'cabinet' | 'client'): string {
  const debut = genre === 'article'
    ? 'Cet article a changé depuis sa lecture : la fenêtre le montre maintenant tel qu’il est enregistré.'
    : 'Ce client a changé depuis sa lecture : la fenêtre montre maintenant sa fiche telle qu’elle est enregistrée.'
  return espace === 'cabinet'
    ? `${debut} Reportez-y la modification voulue, puis enregistrez.`
    : `${debut} Reporte-y la modification voulue, puis enregistre.`
}
