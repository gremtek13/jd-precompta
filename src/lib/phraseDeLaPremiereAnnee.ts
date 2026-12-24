import { accorderLeGroupe } from './pluriel'

// CE QUE LE CHOIX DE LA PREMIÈRE ANNÉE TENUE RÉCLAME (CABNEUF-Q4, décision du cabinet du 19/12/2026) : l'année en cours reste proposée
// d'emblée, et la phrase sous le champ dit ce que ce choix demande — les relevés de chaque mois FINI de l'année —, pour que le cabinet
// qui commence en janvier prochain le sache avant d'enregistrer. Les mois se comptent au jour de Paris PASSÉ en paramètre (jamais lu au
// chargement d'un module ni ici : l'appelant donne `aujourdHuiAParis()` au rendu).
//
// La règle que la phrase dit est celle de `exercicesAReclamer` : rien ne se réclame avant la première année tenue, l'exercice en cours
// compris (CABNEUF-Q5) — l'exercice en cours, s'il est tenu, ses mois finis ; le précédent seulement s'il n'est pas antérieur à elle.

/** Le nombre de mois finis de l'année du jour : de 0 (en janvier) à 11 (en décembre). */
export function moisFinisDeLAnnee(aujourdHui: string): number {
  return Number(aujourdHui.slice(5, 7)) - 1
}

/** La phrase sous le champ pour l'année saisie (un entier jugé par `lireLaSaisieDeLaPremiereAnnee`), au jour donné (AAAA-MM-JJ). */
export function phraseDeLaPremiereAnnee(annee: number, aujourdHui: string): string {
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
  if (annee < courante) {
    return finis === 0
      ? `Les relevés des 12 mois de ${precedente} seront réclamés ; aucun mois de ${courante} n’est encore fini.`
      : `Les relevés de chaque mois fini seront réclamés : les 12 mois de ${precedente} et ${accorderLeGroupe(finis, 'mois fini[s]')} de ${courante} à ce jour.`
  }
  const reclames = finis === 0
    ? `Aucun mois de ${courante} n’est encore fini : rien n’est réclamé avant la fin de janvier.`
    : `Les relevés de chaque mois fini de ${courante} seront réclamés : ${accorderLeGroupe(finis, 'mois')} à ce jour.`
  return `${reclames} ${conseil}`
}
