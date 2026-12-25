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
// CE QUE LA RÈGLE RETIRE, ET CE QU'ELLE LAISSE : tout exercice antérieur à la première année tenue, l'exercice en cours compris
// (CABNEUF-Q5) — un dossier créé en décembre pour une tenue qui commence en janvier ne se voit rien réclamer de l'année qui finit ;
// l'exercice en cours reste rendu, sans aucun mois attendu (`tenueDes`, lib/resteAEnvoyer.ts). Ni ce qui est déjà dit ailleurs (un
// exercice validé, une clôture cochée) : la première année ne fait que retirer, jamais ajouter une demande.
//
// ÉCRIT PAR LE CABINET DU DOSSIER SEUL (`dossiers_update`, `admin_du_dossier`), lu aussi par ses accès clients : les écrans du
// client (« Mes pièces », l'accueil) la suivent aussi (NEUF3Q3-Q1 (A), décision du cabinet du 03/12/2026) — les trois écrans disent
// la même chose au même moment. Même règle que le cabinet : sous `PREMIERE_ANNEE_TENUE_PREVUE`, la colonne du dossier AFFICHÉ ; une
// colonne non lue ou une lecture ratée vaut nul, et le client se voit réclamer comme hier (le sens sûr).

/** Le drapeau de la migration `premiere_annee_tenue` (NEUF3-Q3 (A), en production depuis le 03/12/2026, 284, par l'outil, sur
 *  l'accord du cabinet — NEUF3Q3-migration (A)) : LEVÉ. Baissé (le retour : il se baisse AVANT le `drop column`), aucune lecture
 *  ne nomme la colonne, « Nouveau dossier » n'écrit rien de plus, la carte de l'onglet Informations ne s'offre pas, et la Vue
 *  d'ensemble comme le tableau de bord réclament l'exercice précédent comme hier, à l'octet — l'état que les tests gardent éprouvé. */
export const PREMIERE_ANNEE_TENUE_PREVUE: boolean = true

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

/** La première année tenue lue par une requête dédiée (« Mes pièces », qui ne lit pas la ligne du dossier en entier) : l'entier
 *  que la base garde, sinon nul — une lecture ratée, refusée ou qui lève se lit « non dite », jamais un défaut deviné. La requête
 *  ne se bâtit que sous `PREMIERE_ANNEE_TENUE_PREVUE` : baissé, la colonne n'existe pas et la nommer ferait refuser la lecture. */
export async function lireLaPremiereAnneeTenue(
  requete: PromiseLike<{ data: { premiere_annee_tenue?: number | null } | null; error: unknown }>,
): Promise<number | null> {
  try {
    const { data, error } = await requete
    return error ? null : premiereAnneeTenueDe(data)
  } catch {
    return null
  }
}

/** L'année que « Nouveau dossier » pose : l'année en cours AU JOUR DE PARIS — la date civile du cabinet, jamais
 *  `toISOString().slice(0, 10)` sur « maintenant », qui donnerait l'année d'hier entre minuit et une ou deux heures du matin à
 *  la Saint-Sylvestre (lib/format.ts, `aujourdHuiAParis`). */
export function premiereAnneeALaCreation(): number {
  return anneeDe(aujourdHuiAParis())
}

/** PREMIERE-ANNEE-JANV-Q1 (B), derrière `PREMIERE_ANNEE_PRECEDENTE_EN_JANVIER_PREVUE` (levé le 25/12/2026) : l'année que « Nouveau dossier »
 *  propose au jour de Paris DONNÉ (AAAA-MM-JJ, jamais lu ici) — en janvier, l'année précédente, l'exercice qui vient de finir ;
 *  de février à décembre, l'année en cours. */
export function premiereAnneeProposeeLe(aujourdHui: string): number {
  const annee = anneeDe(aujourdHui)
  return aujourdHui.slice(5, 7) === '01' ? annee - 1 : annee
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

/** L'exercice que la carte de la balance reprise propose d'emblée (BAL-EXERCICE-Q1 (A), 20/12/2026) : la première année tenue du
 *  dossier quand elle est dite — la balance de fin 2024 du premier dossier réel ouvre 2025, et un clic distrait ouvrait 2026 —,
 *  sinon l'année en cours. Non lue (`undefined`) ou nulle, l'année en cours, comme hier. Le cabinet en choisit toujours une autre. */
export function exerciceProposeALaReprise(anneeCourante: number, premiereAnneeTenue: number | null | undefined): number {
  return typeof premiereAnneeTenue === 'number' && Number.isInteger(premiereAnneeTenue) ? premiereAnneeTenue : anneeCourante
}

/** Les exercices que la carte offre : trois ans avant l'année en cours jusqu'à l'année suivante, et la première année tenue quand
 *  elle tombe hors de cette fenêtre — l'exercice proposé est toujours l'un de ceux qu'on peut choisir. Triés. */
export function exercicesProposesALaReprise(anneeCourante: number, premiereAnneeTenue: number | null | undefined): number[] {
  const annees = [anneeCourante - 3, anneeCourante - 2, anneeCourante - 1, anneeCourante, anneeCourante + 1]
  const proposee = exerciceProposeALaReprise(anneeCourante, premiereAnneeTenue)
  return annees.includes(proposee) ? annees : [...annees, proposee].sort((a, b) => a - b)
}
