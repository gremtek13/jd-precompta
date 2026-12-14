// LA DATE DE RÈGLEMENT D'UNE FACTURE À UNE ENTREPRISE (FAC-061 et FAC-127 du référentiel, comparaison n° 2, 04/12/2026).
//
// Le code de commerce, art. L441-9, I, range parmi les mentions de la facture « la date à laquelle le règlement doit
// intervenir » ; l'art. L441-10, I, borne le délai convenu entre professionnels à soixante jours après la date d'émission
// de la facture, ou, par dérogation expressément stipulée au contrat et sans abus manifeste, à quarante-cinq jours fin de
// mois. Hier, la date d'échéance ne s'exigeait qu'à la transmission par une plateforme (`refusEmission` de
// lib/factureCii.ts) : une facture à une entreprise se validait sans elle, et une facture validée ne se corrige que par
// un avoir.
//
// Une règle d'ÉCRAN, comme le refus des pénalités (`refusSansPenalites`, lib/mentionsFigeesVue.ts) : la base, elle,
// valide une facture sans échéance (aucune contrainte sur `factures_emises.date_echeance`). L'écran est plus strict
// qu'elle, pour tout auteur ; le brouillon reste enregistrable sans échéance. Un particulier, un client « à préciser »
// ou établi hors de France : rien, comme pour les pénalités. Un avoir ne porte pas de date de règlement.
//
// Le délai au-delà de soixante jours se DIT, jamais ne se refuse : la dérogation des quarante-cinq jours fin de mois
// dépend d'un contrat que l'application ne lit pas, et peut porter l'échéance au-delà de soixante jours. Il ne se dit
// qu'à un assujetti : un organisme public paie sous le délai de la commande publique, que ce module ne juge pas.
//
// Les phrases ne tutoient ni ne vouvoient : le formulaire des factures sert les deux espaces.
import { ajouterJours } from './format'
import { versEntreprise, type SaisieMentions } from './mentionsFacture'

export const DELAI_LEGAL_ENTRE_PROFESSIONNELS_JOURS = 60

export const REFUS_SANS_ECHEANCE = 'Une facture à une entreprise porte la date à laquelle le règlement doit intervenir '
  + '(code de commerce, art. L441-9) : la date d’échéance est à saisir avant la validation. Le brouillon s’enregistre sans elle.'

export interface EcheanceSaisie {
  type: 'facture' | 'avoir'
  // Vide : « à préciser ».
  typeClient: SaisieMentions['typeClient']
  // Les dates TELLES QU'ELLES PARTENT : « AAAA-MM-JJ », ou vide.
  dateEmission: string
  dateEcheance: string
}

const DATE_CIVILE = /^\d{4}-\d{2}-\d{2}$/

/** Ce qui retient la validation : une facture à une entreprise (assujetti, organisme public) sans date d'échéance. */
export function refusSansEcheance(s: EcheanceSaisie): string | null {
  if (s.type !== 'facture' || !versEntreprise(s.typeClient)) return null
  return DATE_CIVILE.test(s.dateEcheance.trim()) ? null : REFUS_SANS_ECHEANCE
}

/**
 * Ce qui se dit sous les dates, sans rien retenir : une facture à un assujetti dont l'échéance tombe plus de soixante
 * jours après sa date d'émission. Muet tant que l'une des deux dates manque.
 */
export function avisDuDelaiDePaiement(s: EcheanceSaisie): string | null {
  if (s.type !== 'facture' || s.typeClient !== 'assujetti') return null
  const emission = s.dateEmission.trim()
  const echeance = s.dateEcheance.trim()
  if (!DATE_CIVILE.test(emission) || !DATE_CIVILE.test(echeance)) return null
  if (echeance <= ajouterJours(emission, DELAI_LEGAL_ENTRE_PROFESSIONNELS_JOURS)) return null
  return 'L’échéance tombe plus de soixante jours après la date d’émission. Entre professionnels, le délai convenu ne '
    + 'dépasse pas soixante jours après l’émission de la facture, ou quarante-cinq jours fin de mois si un contrat le '
    + 'stipule expressément (code de commerce, art. L441-10, I). La validation reste offerte.'
}

/**
 * L'échéance antérieure à la date d'émission (FACT-ECH2-Q1 (A), réponse du cabinet du 14/12/2026) : presque toujours une faute
 * de frappe, parfois voulue (une facture émise après un règlement convenu). Un avis sous les dates, jamais un refus, pour tout
 * client : la validation reste offerte. Muet sur un avoir et tant que l'une des deux dates manque.
 */
export function avisDeLEcheanceAnterieure(s: EcheanceSaisie): string | null {
  if (s.type !== 'facture') return null
  const emission = s.dateEmission.trim()
  const echeance = s.dateEcheance.trim()
  if (!DATE_CIVILE.test(emission) || !DATE_CIVILE.test(echeance)) return null
  if (echeance >= emission) return null
  return 'L’échéance tombe avant la date d’émission de la facture : les deux dates sont à vérifier. La validation reste offerte.'
}
