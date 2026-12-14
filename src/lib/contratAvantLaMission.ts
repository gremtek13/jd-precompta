import { accorderLeGroupe } from './pluriel'
import { dateAParis, formatDate } from './format'
import { etatDeLaLettre, lettresEnVigueur, type LettreLue } from './lettresDeMission'

// LE CONTRAT ÉCRIT AVANT LA MISSION (comparaison n° 9, OEC-031 et OEC-037, 04/12/2026). Deux constats, jamais un refus ni
// un conseil, tirés des lettres de mission lues EN ENTIER par la carte du dossier du cabinet (une lecture partielle n'y
// offre rien, et ce module n'est appelé que sur une lecture complète) :
// - une lettre acceptée dont la signature suit la date d'effet : ses honoraires n'étaient pas convenus par écrit avant
//   l'exercice de la mission ;
// - les dossiers du cabinet qu'aucune lettre acceptée ne couvre aujourd'hui, chacun avec ce que dit sa dernière lettre.
// Sources, relues le 04/12/2026 : ordonnance n° 45-2138 du 19/09/1945, art. 24 (version en vigueur depuis le 24/05/2019,
// loi n° 2019-486, art. 35 ; Légifrance LEGIARTI000038586826) — le montant et les modalités des honoraires sont convenus
// par écrit avec les clients, librement et préalablement à l'exercice des missions ; décret n° 2012-432 du 30/03/2012,
// art. 151 (version en vigueur depuis le 01/01/2023) — un contrat écrit définissant la mission, qui peut prendre la forme
// d'une lettre de mission. Les normes AFNOR ne sont ni lues ni citées.

/** La référence que les deux constats citent, une fois. */
export const SOURCE_DU_CONTRAT_AVANT_LA_MISSION =
  'ordonnance n° 45-2138, art. 24 : honoraires convenus par écrit, préalablement à l’exercice des missions ; décret n° 2012-432, art. 151'

/** Le jour de l'acceptation d'une lettre : la date de signature du papier, sinon le jour à Paris de l'acceptation. */
export function jourDeLAcceptation(l: Pick<LettreLue, 'acceptee_le'> & { signee_le: string | null }): string | null {
  if (l.signee_le !== null && l.signee_le !== '') return l.signee_le
  return l.acceptee_le === null ? null : dateAParis(l.acceptee_le)
}

/**
 * Le constat d'une lettre signée APRÈS sa date d'effet, ou null. Sert aussi avant le clic, sur la date saisie dans la
 * réponse (`signee_le` saisie, `acceptee_le` nulle). Une date absente ou illisible ne dit rien.
 */
export function avisDeLaSignatureApresLEffet(
  l: Pick<LettreLue, 'acceptee_le' | 'date_effet'> & { signee_le: string | null },
): string | null {
  const signee = jourDeLAcceptation(l)
  const DATE = /^\d{4}-\d{2}-\d{2}$/
  if (signee === null || l.date_effet === null || !DATE.test(signee) || !DATE.test(l.date_effet)) return null
  if (signee <= l.date_effet) return null
  return `Signée le ${formatDate(signee)}, après sa date d’effet du ${formatDate(l.date_effet)} (${SOURCE_DU_CONTRAT_AVANT_LA_MISSION}).`
}

/** Un dossier du cabinet qu'aucune lettre en vigueur ne couvre aujourd'hui, et ce que dit sa dernière lettre. */
export interface DossierSansLettre { id: string; nom: string; constat: string }

type LettreDuConstat = LettreLue & { cree_le: string }

function constatDeLaDerniere(l: LettreDuConstat, aujourdhui: string): string {
  switch (etatDeLaLettre(l, aujourdhui)) {
    case 'brouillon': return 'une lettre en brouillon'
    case 'proposee': return `une lettre proposée le ${formatDate(l.proposee_le === null ? null : dateAParis(l.proposee_le))}, sans réponse`
    case 'acceptee': return `une lettre acceptée, d’effet le ${formatDate(l.date_effet)}`
    case 'echue': return `la dernière lettre a pris fin le ${formatDate(l.fin_initiale)}, sans reconduction`
    case 'resiliee': return `la dernière lettre est résiliée au ${formatDate(l.fin_au)}`
    case 'refusee': return 'la dernière lettre a été refusée'
    case 'retiree': return 'la dernière lettre a été retirée'
  }
}

/**
 * Les dossiers (hors du dossier du cabinet, que l'appelant n'y met pas) qu'aucune lettre en vigueur ne couvre au jour
 * donné, dans l'ordre des dossiers reçus. La dernière lettre d'un dossier est la plus récemment créée (puis l'identifiant).
 * Un dossier conservé (le client est parti, sa conservation de dix ans court) n'y entre pas : aucune mission ne l'attend
 * (LM-CONSERVES-Q1 (A), 14/12/2026). Sur des listes lues EN ENTIER seulement.
 */
export function dossiersSansLettreEnVigueur(
  dossiers: readonly { id: string; nom: string }[],
  lettres: readonly LettreDuConstat[],
  aujourdhui: string,
  conserves: ReadonlySet<string>,
): DossierSansLettre[] {
  const sans: DossierSansLettre[] = []
  for (const d of dossiers) {
    if (conserves.has(d.id)) continue
    if (lettresEnVigueur(lettres, d.id, aujourdhui).length > 0) continue
    const siennes = lettres.filter((l) => l.dossier_client_id === d.id)
    const derniere = siennes.reduce<LettreDuConstat | null>((a, b) => (a === null || b.cree_le > a.cree_le
      || (b.cree_le === a.cree_le && b.id > a.id) ? b : a), null)
    sans.push({ id: d.id, nom: d.nom, constat: derniere === null ? 'aucune lettre' : constatDeLaDerniere(derniere, aujourdhui) })
  }
  return sans
}

/**
 * OEC9-Q3 (A), réponse du cabinet du 07/12/2026 : la ligne du tableau de bord qui compte les dossiers qu'aucune lettre en
 * vigueur ne couvre aujourd'hui, et mène à l'écran des lettres. Nulle sur zéro : la ligne ne se dit qu'à propos de quelque chose.
 * À n'appeler que sur une lecture des lettres faite en entier.
 */
export function phraseDesDossiersSansLettre(nombre: number): string | null {
  if (nombre <= 0) return null
  return `${accorderLeGroupe(nombre, 'dossier[s] sans lettre de mission en vigueur aujourd’hui')} — le contrat se conclut par écrit `
    + 'avant la mission (ordonnance n° 45-2138, art. 24).'
}

/** Une lettre reconduite tacitement dont l'anniversaire de l'année est passé depuis moins d'un mois : à réexaminer. */
export interface LettreAReexaminer { id: string; nom: string; anniversaire: string }

/** Combien de jours le rappel reste dit après l'anniversaire : un mois, puis il se tait jusqu'à l'année suivante. */
export const JOURS_DU_RAPPEL_DE_REEXAMEN = 30

const DATE_CIVILE = /^\d{4}-\d{2}-\d{2}$/

/** L'anniversaire d'une date d'effet dans l'année donnée ; le 29 février, le 28 d'une année qui n'en a pas. */
function anniversaireEn(dateEffet: string, annee: number): string {
  const mmjj = dateEffet.slice(5)
  const bissextile = (annee % 4 === 0 && annee % 100 !== 0) || annee % 400 === 0
  return `${annee}-${mmjj === '02-29' && !bissextile ? '02-28' : mmjj}`
}

const joursEntre = (du: string, au: string) => Math.round((Date.UTC(+au.slice(0, 4), +au.slice(5, 7) - 1, +au.slice(8, 10))
  - Date.UTC(+du.slice(0, 4), +du.slice(5, 7) - 1, +du.slice(8, 10))) / 86_400_000)

/**
 * OEC9-Q1 (A), réponse du cabinet du 07/12/2026 : le réexamen d'une mission reconduite tacitement se rappelle chaque année, à la
 * date anniversaire de la lettre (sa date d'effet). Aucun texte lu ne fixe la périodicité : elle est au choix du cabinet. Une
 * lettre EN VIGUEUR aujourd'hui (`lettresEnVigueur`), acceptée avec reconduction tacite et passée sa fin initiale, se dit du jour
 * de son anniversaire de l'année pendant `JOURS_DU_RAPPEL_DE_REEXAMEN` jours. Un rappel discret, jamais un blocage ; rien ne
 * se garde (l'application ne sait pas si le réexamen a eu lieu). Dans l'ordre des dossiers reçus. Sur des listes lues en entier.
 */
export function lettresAReexaminer(
  dossiers: readonly { id: string; nom: string }[],
  lettres: readonly LettreLue[],
  aujourdhui: string,
): LettreAReexaminer[] {
  if (!DATE_CIVILE.test(aujourdhui)) return []
  const annee = Number(aujourdhui.slice(0, 4))
  const rappels: LettreAReexaminer[] = []
  for (const d of dossiers) {
    for (const l of lettresEnVigueur(lettres, d.id, aujourdhui)) {
      if (!l.reconduction_tacite || l.fin_initiale === null || !(l.fin_initiale < aujourdhui)) continue
      if (l.date_effet === null || !DATE_CIVILE.test(l.date_effet)) continue
      // L'anniversaire le plus récent qui ne soit pas à venir : celui de l'année, sinon celui de l'année d'avant (un rappel
      // ouvert fin décembre se dit encore en janvier).
      const cetteAnnee = anniversaireEn(l.date_effet, annee)
      const anniversaire = cetteAnnee <= aujourdhui ? cetteAnnee : anniversaireEn(l.date_effet, annee - 1)
      if (anniversaire <= l.fin_initiale) continue
      if (joursEntre(anniversaire, aujourdhui) < JOURS_DU_RAPPEL_DE_REEXAMEN) rappels.push({ id: l.id, nom: d.nom, anniversaire })
    }
  }
  return rappels
}
