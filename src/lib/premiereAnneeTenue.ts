import { anneeDe, aujourdHuiAParis } from './format'

// LA PREMIÈRE ANNÉE TENUE D'UN DOSSIER (NEUF3-Q3 (A), décision du cabinet du 03/12/2026 : « une première année tenue par dossier,
// en base, aucun exercice antérieur réclamé »). Un dossier que le cabinet commence à tenir en 2026 se voyait réclamer à la Vue
// d'ensemble et au tableau de bord les douze relevés de 2025 : la règle réclame l'exercice précédent tant qu'il n'est ni clôturé ni
// validé (`exercicesAReclamer`, lib/resteAEnvoyer.ts), et un exercice jamais tenu n'est ni l'un ni l'autre. C'est du bruit, et une
// mise en garde permanente cesse d'être lue. Ce que l'application ne peut pas deviner, le cabinet le dit : la première année qu'il
// tient, par dossier (`dossiers.premiere_annee_tenue`, supabase/schema/20261203134249_premiere_annee_tenue.sql).
//
// NUL VEUT DIRE « NON DIT », ET TOUT SE RÉCLAME COMME HIER : un dossier d'avant, une sauvegarde d'avant restaurée, une colonne
// absente d'une lecture. La base ne pose aucun défaut (une restauration d'avant y aurait mis l'année du jour et tairait des exercices) :
// c'est l'application qui pose l'année en cours quand le cabinet CRÉE un dossier (`premiereAnneeALaCreation`), jamais elle qui
// devine pour un dossier existant.
//
// CE QUE LA RÈGLE RETIRE, ET CE QU'ELLE LAISSE : l'exercice PRÉCÉDENT, quand il est antérieur à la première année tenue. Jamais
// l'exercice en cours : il se réclame toujours — un dossier dont la première année tenue serait dite dans l'avenir ne se tait pas
// pour autant sur l'année où l'on est. Ni ce qui est déjà dit ailleurs (un exercice validé, une clôture cochée) : la première
// année ne fait que retirer, jamais ajouter une demande.
//
// ÉCRIT PAR LE CABINET DU DOSSIER SEUL (`dossiers_update`, `admin_du_dossier`), lu aussi par ses accès clients : les écrans du
// client (« Mes pièces », l'accueil) gardent la règle d'hier tant que le cabinet n'a pas tranché NEUF3Q3-Q1 — ils passent `null`
// à `exercicesAReclamer`, explicitement.

/** Le drapeau de la migration `premiere_annee_tenue` (NEUF3-Q3 (A), en production depuis le 03/12/2026, 284, par l'outil, sur
 *  l'accord du cabinet — NEUF3Q3-migration (A)) : LEVÉ. Baissé (le retour : il se baisse AVANT le `drop column`), aucune lecture
 *  ne nomme la colonne, « Nouveau dossier » n'écrit rien de plus, la carte de l'onglet Informations ne s'offre pas, et la Vue
 *  d'ensemble comme le tableau de bord réclament l'exercice précédent comme hier, à l'octet — l'état que les tests gardent éprouvé. */
export const PREMIERE_ANNEE_TENUE_PREVUE: boolean = true

/** Ce que les écrans du CLIENT (l'accueil et « Mes pièces ») passent à la règle : `null`, la règle d'hier — ils réclament encore
 *  l'exercice précédent, quelle que soit la première année tenue du dossier. Le périmètre de NEUF3-Q3 (A) est la Vue d'ensemble et le
 *  tableau de bord ; que les écrans du client suivent aussi est une question au cabinet (NEUF3Q3-Q1, recommandation : oui, dans un lot
 *  suivant — les trois écrans disent la même chose au même moment, et le client lit déjà la colonne avec sa ligne de dossier). Une
 *  constante NOMMÉE plutôt qu'un `null` en ligne : le choix est écrit à un seul endroit, que `premiereAnneeTenue.test.ts` garde, et
 *  qui se retrouve d'une recherche le jour où le cabinet tranche. */
export const PREMIERE_ANNEE_TENUE_DES_ECRANS_DU_CLIENT: number | null = null

/** Les bornes de la contrainte `dossiers_premiere_annee_tenue_bornee` (2000 à 2100), jugées ici avant le clic pour que la base
 *  n'ait rien à refuser. La basse est celle de `dossiers_reprise_des_factures_premier_du_mois` : aucun relevé d'avant 2000 ne
 *  s'importe. */
export const PREMIERE_ANNEE_MINIMALE = 2000
export const PREMIERE_ANNEE_MAXIMALE = 2100

/** Cet exercice se réclame-t-il, au regard de la première année tenue ? Nulle (« non dite »), tout se réclame — le sens sûr :
 *  l'échec tombe du côté qui demande un document de trop, jamais du côté qui se tait. */
export function exerciceReclame(annee: number, premiereAnneeTenue: number | null): boolean {
  if (premiereAnneeTenue == null || !Number.isInteger(premiereAnneeTenue)) return true
  return annee >= premiereAnneeTenue
}

/** La première année tenue d'une ligne de `dossiers` telle que la lecture l'a rendue : l'entier que la base garde, sinon nul. Une
 *  colonne absente de la lecture (`undefined`), nulle, ou qui ne serait pas une année de la borne se lit « non dite » — jamais
 *  devinée, jamais un défaut. Ne juge pas le drapeau : c'est l'écran qui l'appelle sous `PREMIERE_ANNEE_TENUE_PREVUE`, pour que
 *  ses deux états se jouent par un accesseur. */
export function premiereAnneeTenueDe(ligne: { premiere_annee_tenue?: number | null } | null | undefined): number | null {
  const annee = ligne?.premiere_annee_tenue
  if (typeof annee !== 'number' || !Number.isInteger(annee)) return null
  return annee >= PREMIERE_ANNEE_MINIMALE && annee <= PREMIERE_ANNEE_MAXIMALE ? annee : null
}

/** L'année que « Nouveau dossier » pose : l'année en cours AU JOUR DE PARIS — la date civile du cabinet, jamais
 *  `toISOString().slice(0, 10)` sur « maintenant », qui donnerait l'année d'hier entre minuit et une ou deux heures du matin à
 *  la Saint-Sylvestre (lib/format.ts, `aujourdHuiAParis`). */
export function premiereAnneeALaCreation(): number {
  return anneeDe(aujourdHuiAParis())
}

/** Ce que la saisie du cabinet dit : rien (« non dite » : le champ vidé remet la colonne à nul), une année, ou un refus aux mots
 *  qui disent pourquoi. */
export type LectureDeLaPremiereAnnee =
  | { etat: 'non_dite' }
  | { etat: 'dite'; annee: number }
  | { etat: 'refusee'; motif: string }

/** La saisie d'une année, lue AVANT le clic : quatre chiffres, entre 2000 et 2100 — la borne de la base. Rien d'autre ne passe :
 *  ni « 26 », ni « 2026.0 », ni « +2026 » ; une saisie vide dit « non dite ». */
export function lireLaSaisieDeLaPremiereAnnee(saisie: string): LectureDeLaPremiereAnnee {
  const texte = saisie.trim()
  if (texte === '') return { etat: 'non_dite' }
  if (!/^\d{4}$/.test(texte)) {
    return { etat: 'refusee', motif: `La première année tenue s’écrit sur quatre chiffres, entre ${PREMIERE_ANNEE_MINIMALE} et ${PREMIERE_ANNEE_MAXIMALE}.` }
  }
  const annee = Number(texte)
  if (annee < PREMIERE_ANNEE_MINIMALE || annee > PREMIERE_ANNEE_MAXIMALE) {
    return { etat: 'refusee', motif: `${annee} est hors de la borne : la première année tenue est comprise entre ${PREMIERE_ANNEE_MINIMALE} et ${PREMIERE_ANNEE_MAXIMALE}.` }
  }
  return { etat: 'dite', annee }
}
