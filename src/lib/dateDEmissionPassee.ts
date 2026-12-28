// UNE FACTURE DATÉE D'UN JOUR NETTEMENT PASSÉ, OU D'UNE ANNÉE ANTÉRIEURE, SE DIT AVANT LA VALIDATION (FACT-ANTIDATE-Q1 (B),
// réponse du cabinet du 27/12/2026).
//
// Établi le 25/12/2026 sur une réplique : le cabinet validait ce jour-là une facture datée du 30/12/2025, qui recevait le
// numéro M2025-0001. La base ne refuse qu'une date à venir, ou d'avant la plus récente de la même série (rangs 17 et 18,
// lib/validationDeLaFacture.ts) ; rien ne disait une date de délivrance passée de plusieurs jours, ou tombée dans l'année
// d'avant. Or la facture porte la date de sa délivrance, et ses numéros suivent une séquence chronologique et continue
// (CGI, ann. II, art. 242 nonies A, I, 1° et 2°) ; elle s'émet dès la réalisation de l'opération (CGI, art. 289, I-3).
//
// Ce module DIT, il ne retient rien (option (B), contre un refus en base) : un brouillon daté du 30/12 et validé le 02/01
// est légitime. Deux cas, jugés sur la date TELLE QU'ELLE PART contre le jour de Paris (celui que la base juge) :
//   - la date passe de plus de `JOURS_AVANT_L_AVIS` jours le jour de Paris ;
//   - la date tombe dans une année civile antérieure à celle du jour de Paris, quel que soit l'écart.
// LE SEUIL : sept jours, une semaine — le temps ordinaire d'un brouillon préparé puis relu, que la doctrine ne chiffre pas
// (la tolérance « de quelques jours » de FAC-017 n'a pas de source sûre au référentiel). C'est un choix de l'écran, rendu au
// cabinet (FACT-ANTIDATE-Q2).
//
// Muet sur une date à venir (le rang 17 la refuse déjà, sous ses mots), sur une date illisible ou vide (refusée ailleurs).
// Les phrases ne tutoient ni ne vouvoient : le formulaire et l'avoir servent les deux espaces.
import { formatDate } from './format'
import { accorder } from './pluriel'

/** Au-delà de ce nombre de jours avant le jour de Paris, la date d'émission se dit. */
export const JOURS_AVANT_L_AVIS = 7

const DATE_CIVILE = /^\d{4}-\d{2}-\d{2}$/
const SOURCE = '(CGI, ann. II, art. 242 nonies A, I ; CGI, art. 289, I-3)'

function joursCivils(date: string): number {
  return Math.round(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / 86_400_000)
}

export interface DateDEmissionAJuger {
  type: 'facture' | 'avoir'
  // La date TELLE QU'ELLE PART : « AAAA-MM-JJ », ou vide.
  dateEmission: string
  // Le jour de Paris (`useJourDeParis`), « AAAA-MM-JJ ».
  aujourdhui: string
}

/** L'avis d'une date d'émission nettement passée ou d'une année antérieure ; null sinon. Jamais un refus. */
export function avisDeLaDateDEmissionPassee(d: DateDEmissionAJuger): string | null {
  const emission = d.dateEmission.trim()
  const jour = d.aujourdhui.trim()
  if (!DATE_CIVILE.test(emission) || !DATE_CIVILE.test(jour) || emission >= jour) return null
  const ecart = joursCivils(jour) - joursCivils(emission)
  const anneeAnterieure = emission.slice(0, 4) < jour.slice(0, 4)
  if (ecart <= JOURS_AVANT_L_AVIS && !anneeAnterieure) return null
  const piece = d.type === 'avoir' ? 'L’avoir est daté' : 'La facture est datée'
  const quand = `${accorder(ecart, 'jour')} avant aujourd’hui`
    + (anneeAnterieure ? `, dans l’année ${emission.slice(0, 4)}, antérieure à celle d’aujourd’hui` : '')
  return `${piece} du ${formatDate(emission)}, ${quand} : une facture porte la date de sa délivrance, et ses numéros `
    + `suivent l’ordre chronologique ${SOURCE}. La date se vérifie avant de valider ; la validation reste offerte.`
}
