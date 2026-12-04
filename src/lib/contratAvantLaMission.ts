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
 * Sur des listes lues EN ENTIER seulement.
 */
export function dossiersSansLettreEnVigueur(
  dossiers: readonly { id: string; nom: string }[],
  lettres: readonly LettreDuConstat[],
  aujourdhui: string,
): DossierSansLettre[] {
  const sans: DossierSansLettre[] = []
  for (const d of dossiers) {
    if (lettresEnVigueur(lettres, d.id, aujourdhui).length > 0) continue
    const siennes = lettres.filter((l) => l.dossier_client_id === d.id)
    const derniere = siennes.reduce<LettreDuConstat | null>((a, b) => (a === null || b.cree_le > a.cree_le
      || (b.cree_le === a.cree_le && b.id > a.id) ? b : a), null)
    sans.push({ id: d.id, nom: d.nom, constat: derniere === null ? 'aucune lettre' : constatDeLaDerniere(derniere, aujourdhui) })
  }
  return sans
}
