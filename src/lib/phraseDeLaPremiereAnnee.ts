import { accorderLeGroupe } from './pluriel'

// CE QUE LE CHOIX DE LA PREMIÈRE ANNÉE TENUE RÉCLAME (CABNEUF-Q4, décision du cabinet du 19/12/2026) : l'année en cours reste proposée
// d'emblée, et la phrase sous le champ dit ce que ce choix demande — les relevés de chaque mois FINI de l'année —, pour que le cabinet
// qui commence en janvier prochain le sache avant d'enregistrer. Les mois se comptent au jour de Paris PASSÉ en paramètre (jamais lu au
// chargement d'un module ni ici : l'appelant donne `aujourdHuiAParis()` au rendu).
//
// La règle que la phrase dit est celle de `exercicesAReclamer` : rien ne se réclame avant la première année tenue, l'exercice en cours
// compris (CABNEUF-Q5) — l'exercice en cours, s'il est tenu, ses mois finis ; le précédent seulement s'il n'est pas antérieur à elle.

/** Les exercices clos (`exercices_clotures`) et les exercices validés, lus À PART : les écrans du client ne jugent que les premiers. */
export interface ExercicesClosOuValides { cloturees: readonly number[]; validees: readonly number[] }

/** Aucun exercice clos ni validé : un dossier neuf, ou des marques illisibles (du côté qui réclame). */
export const AUCUN_EXERCICE_CLOS_NI_VALIDE: ExercicesClosOuValides = { cloturees: [], validees: [] }

/** Le nombre de mois finis de l'année du jour : de 0 (en janvier) à 11 (en décembre). */
export function moisFinisDeLAnnee(aujourdHui: string): number {
  return Number(aujourdHui.slice(5, 7)) - 1
}

/** La phrase sous le champ pour l'année saisie (un entier jugé par `lireLaSaisieDeLaPremiereAnnee`), au jour donné (AAAA-MM-JJ).
 *  `precedenteEnJanvier` : `PREMIERE_ANNEE_PRECEDENTE_EN_JANVIER_PREVUE` (lib/premiereAnneeEnJanvierDrapeau.ts), que l'appelant lit —
 *  levé, l'année précédente proposée en janvier dit aussi l'autre choix ; baissé, la phrase d'hier au caractère près.
 *  `exercices` : les exercices clos et les exercices validés, À PART, sans valeur par défaut — l'exercice précédent clos ne se
 *  réclame plus nulle part (`exercicesAReclamer`), et la phrase ne le réclame pas non plus (an-exercice-propose#1, relecture adverse
 *  du 01/01/2027) ; validé sans être clos, il ne se réclame plus à la Vue d'ensemble ni au tableau de bord (VUE-Q1 (A),
 *  `anneesQuiNeSeReclamentPlus`), mais « Mes pièces » et l'accueil du client, qui ne lisent que les clôtures, le réclament encore, et
 *  la phrase le dit (jourb-2#1). Une liste illisible se passe vide, du côté qui réclame. */
export function phraseDeLaPremiereAnnee(
  annee: number, aujourdHui: string, precedenteEnJanvier: boolean, exercices: ExercicesClosOuValides,
): string {
  const courante = Number(aujourdHui.slice(0, 4))
  const finis = moisFinisDeLAnnee(aujourdHui)
  const suivante = courante + 1
  const precedente = courante - 1
  // En janvier (24/12/2026, le parcours du cabinet rejoué en janvier 2027), le conseil de l'année suivante n'a plus d'objet : un
  // dossier ouvert ce mois-là l'est le plus souvent pour l'exercice qui vient de finir, dont la 2035 reste à faire. L'année en cours
  // reste proposée (CABNEUF-Q4) ; seul le conseil change de sens, et aucun « 0 mois fini » ne s'écrit.
  const conseil = finis === 0
    ? `Si la tenue commence avec ${precedente}, l’exercice qui vient de finir, choisissez ${precedente}.`
    : `Si la tenue commence en janvier ${suivante}, choisissez ${suivante}.`
  if (annee > courante) {
    return `Rien ne sera réclamé avant janvier ${annee} : ni les relevés, ni les appels de cotisation, ni les pièces de ${courante}.`
  }
  const precedenteClose = exercices.cloturees.includes(precedente)
  if (annee < courante && (precedenteClose || exercices.validees.includes(precedente))) {
    // L'exercice précédent clos ou validé ne se réclame plus, quelle que soit la première année tenue : seuls les mois finis de
    // l'année en cours, et aucun conseil de changer l'année pour faire taire une demande qui n'existe pas. Validé sans être clos,
    // les écrans du client le réclament encore jusqu'à sa clôture : la phrase borne ce qu'elle affirme.
    const clos = precedenteClose
      ? `L’exercice ${precedente}, clos ou validé, ne se réclame plus.`
      : `L’exercice ${precedente}, validé, ne se réclame plus à la Vue d’ensemble ni au tableau de bord ; « Mes pièces » et l’accueil `
        + `de votre client le réclament jusqu’à sa clôture.`
    return finis === 0
      ? `${clos} Aucun mois de ${courante} n’est encore fini${precedenteClose ? ' : rien n’est réclamé avant la fin de janvier' : ''}.`
      : `${clos} Les relevés de chaque mois fini de ${courante} seront réclamés : ${accorderLeGroupe(finis, 'mois')} à ce jour.`
  }
  if (annee < courante) {
    // PREMIERE-ANNEE-JANV-Q1 (B) : en janvier, l'année précédente est celle que « Nouveau dossier » propose ; la phrase dit aussi
    // l'autre choix, comme celle de l'année en cours dit le sien.
    const autreChoix = precedenteEnJanvier && annee === precedente
      ? ` Si la tenue ne commence qu’avec ${courante}, choisissez ${courante} : rien de ${precedente} ne sera réclamé.` : ''
    return finis === 0
      ? `Les relevés des 12 mois de ${precedente} seront réclamés ; aucun mois de ${courante} n’est encore fini.${autreChoix}`
      : `Les relevés de chaque mois fini seront réclamés : les 12 mois de ${precedente} et ${accorderLeGroupe(finis, 'mois fini[s]')} de ${courante} à ce jour.`
  }
  const reclames = finis === 0
    ? `Aucun mois de ${courante} n’est encore fini : rien n’est réclamé avant la fin de janvier.`
    : `Les relevés de chaque mois fini de ${courante} seront réclamés : ${accorderLeGroupe(finis, 'mois')} à ce jour.`
  return `${reclames} ${conseil}`
}
