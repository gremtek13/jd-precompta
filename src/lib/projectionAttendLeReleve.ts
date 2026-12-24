import { libelleDuMois } from './hausseDuChiffreDAffaires'
import type { ModeComptable } from './types'

// LA PROJECTION QUI ATTEND LE RELEVÉ (SIM-COUV-Q1 (A), préparée le 24/12/2026 derrière `PROJECTION_ATTEND_LE_RELEVE_PREVUE`
// baissé, lib/projectionAttendLeReleveDrapeau.ts).
//
// LE DÉFAUT. Au 1er février, tant que le relevé de janvier n'est pas importé, « Ma simulation » (espace client, sous « Banque »)
// disait « Recettes encaissées à ce jour : 0,00 € » et projetait 0,00 € sur l'année — un faux zéro, que l'onglet Estimation du
// cabinet fait aussi : en trésorerie, les recettes et les cotisations comptent à la date du mouvement qui les paie, et un mois
// sans relevé n'en a aucun.
//
// LA RÈGLE. Celle de « Mon année » et de l'alerte du chiffre d'affaires, RÉUTILISÉE, jamais recopiée : un mois est reçu quand il
// est couvert jusqu'à son dernier jour par un relevé contrôlé cohérent, sur CHAQUE compte bancaire qui l'attend
// (`moisRecusDuReleve`, lib/hausseDuChiffreDAffaires.ts, lu par `lireLesMoisRecusDuReleve`, lib/exportParPeriodeLecture.ts). La
// projection se tait tant qu'un mois ÉCOULÉ de l'année (de janvier au mois qui précède celui du jour, à Paris) n'est pas reçu,
// et dit le premier qui manque et le dernier mois couvert. Le mois en cours ne s'attend pas : il n'est pas fini, et
// l'annualisation divise déjà par les mois réellement écoulés. En janvier, aucun mois n'est écoulé : la phrase d'hier (« la
// projection s'affichera à la fin janvier ») reste seule. En engagement, la facture fait le chiffre d'affaires, encaissée ou
// non : rien n'attend le relevé.
//
// LA PRÉCISION DU 24/12/2026 (relecture adverse, avant la réponse du cabinet). Lue seule, la règle ferait taire TOUTE L'ANNÉE la
// projection d'un dossier en trésorerie qui n'a aucun relevé contrôlé — tenu par ses seules pièces, ou dont les relevés ne se
// contrôlent pas (un CSV sans solde) : le compte principal attend chaque mois, et aucun ne serait jamais reçu. De même l'année du
// début d'activité : le principal, sans ouverture saisie, attend janvier, qu'aucun relevé ne couvrira. La projection n'attend donc
// un mois qu'à partir du PREMIER relevé contrôlé cohérent du dossier (`premierJourControle`, tous comptes) : les mois d'avant le
// sien ne s'attendent pas, ni le sien s'il ne commence pas le 1er (un relevé du 5 au 4, un début d'activité le 15) ; sans aucun
// relevé contrôlé, rien n'attend, et l'écran le dit (`sans_releve`) — la projection se calcule comme hier, sous une phrase qui
// dit qu'elle n'attend aucun relevé. Le faux zéro du 1er février reste fermé pour tout dossier qui a déjà un relevé contrôlé.
//
// Un module PUR : ni base, ni horloge (le jour se passe). Ses mots sont ceux du cabinet, vouvoyé ; la phrase du client, qui le
// tutoie, vit avec les autres mots de « Ma simulation » (`phraseDeLAttenteAuClient`, lib/projectionDeLaSimulation.ts).

/** Ce qu'attend la projection : rien (`libre`) ; rien, faute d'aucun relevé contrôlé au dossier (`sans_releve`, dit à l'écran) ; ou
 *  le premier mois écoulé non couvert (AAAA-MM) et le dernier couvert. */
export type AttenteDuReleve =
  | { etat: 'libre' }
  | { etat: 'sans_releve' }
  | { etat: 'attend'; mois: string; dernierCouvert: string | null }

/** Combien de mois se remontent pour dire le dernier couvert : au-delà, « aucun mois n'est encore couvert ». */
const MOIS_REMONTES = 36

function moisPrecedent(mois: string): string {
  const annee = Number(mois.slice(0, 4))
  const m = Number(mois.slice(5, 7))
  return m === 1 ? `${annee - 1}-12` : `${annee}-${String(m - 1).padStart(2, '0')}`
}

/** Le premier mois que la projection attend : celui du premier jour contrôlé s'il en est le 1er, sinon le suivant. */
function premierMoisAttendu(premierJourControle: string): string {
  const mois = premierJourControle.slice(0, 7)
  if (premierJourControle.slice(8, 10) === '01') return mois
  const annee = Number(mois.slice(0, 4))
  const m = Number(mois.slice(5, 7))
  return m === 12 ? `${annee + 1}-01` : `${annee}-${String(m + 1).padStart(2, '0')}`
}

/**
 * L'attente de la projection au jour donné (AAAA-MM-JJ, à Paris) : en trésorerie, le premier mois écoulé de l'année que `recu`
 * ne reçoit pas, à partir du premier relevé contrôlé du dossier (`premierJourControle`), et le dernier mois que `recu` reçoit avant
 * le mois du jour (sur trois ans au plus) ; `sans_releve` quand un mois est écoulé et que le dossier n'a aucun relevé contrôlé ;
 * sinon `libre`.
 */
export function attenteDuReleve(
  aujourdHui: string, modeComptable: ModeComptable, recu: (mois: string) => boolean, premierJourControle: string | null,
): AttenteDuReleve {
  if (modeComptable !== 'tresorerie') return { etat: 'libre' }
  const annee = aujourdHui.slice(0, 4)
  const moisDuJour = Number(aujourdHui.slice(5, 7))
  // En janvier, aucun mois n'est écoulé : rien à attendre ni à dire.
  if (moisDuJour === 1) return { etat: 'libre' }
  if (premierJourControle === null) return { etat: 'sans_releve' }
  const depuis = premierMoisAttendu(premierJourControle)
  let manquant: string | null = null
  for (let m = 1; m < moisDuJour && manquant === null; m++) {
    const mois = `${annee}-${String(m).padStart(2, '0')}`
    if (mois >= depuis && !recu(mois)) manquant = mois
  }
  if (manquant === null) return { etat: 'libre' }
  let dernierCouvert: string | null = null
  let mois = moisPrecedent(aujourdHui.slice(0, 7))
  for (let i = 0; i < MOIS_REMONTES && dernierCouvert === null; i++, mois = moisPrecedent(mois)) {
    if (recu(mois)) dernierCouvert = mois
  }
  return { etat: 'attend', mois: manquant, dernierCouvert }
}

/** « de janvier », « d'avril », « d'août », « d'octobre » : le mois seul (le client) ou avec son année (le cabinet). */
export function duMois(mois: string, avecLAnnee: boolean): string {
  const libelle = libelleDuMois(mois)
  const dit = avecLAnnee ? libelle : libelle.split(' ')[0]
  return /^[aeiouéèêâàîôûœ]/i.test(dit) ? `d’${dit}` : `de ${dit}`
}

/** « Dernier mois couvert : décembre 2026. », ou qu'aucun ne l'est : des mots neutres, dits aux deux espaces. */
export function phraseDuDernierCouvert(dernierCouvert: string | null): string {
  return dernierCouvert === null
    ? 'Aucun mois n’est encore couvert par un relevé contrôlé.'
    : `Dernier mois couvert : ${libelleDuMois(dernierCouvert)}.`
}

/** Ce que l'onglet Estimation dit à la place des quatre chiffres de sa projection (le cabinet, vouvoyé). */
export function phraseDeLAttenteAuCabinet(attente: Extract<AttenteDuReleve, { etat: 'attend' }>): string {
  return `La projection attend le relevé ${duMois(attente.mois, true)} : tant que ce mois n’est pas couvert par un relevé contrôlé, `
    + 'sur chaque compte bancaire qui l’attend, les recettes à ce jour seraient comptées trop bas, et la projection avec elles. '
    + `${phraseDuDernierCouvert(attente.dernierCouvert)} Importez le relevé de ce mois dans l’onglet Banque ; s’il y est déjà, la carte `
    + '« Un relevé ne tient plus depuis son import » dit pourquoi il ne compte pas.'
}

/** L'onglet Estimation, le dossier sans aucun relevé contrôlé : la projection se calcule, et la phrase dit qu'elle n'attend rien. */
export const PROJECTION_SANS_RELEVE_CONTROLE = 'Le dossier n’a encore aucun relevé bancaire contrôlé : la projection se calcule sur ce '
  + 'qui est saisi, sans attendre le relevé, et compterait trop bas les recettes qu’un relevé non importé apporterait.'

/** L'onglet Estimation, les relevés contrôlés lus en partie ou refusés : la projection est suspendue. */
export const PROJECTION_SANS_RELEVES_LUS = 'La projection attend les relevés contrôlés du dossier, qui n’ont pas pu être lus en entier.'

/** L'onglet Estimation, les relevés contrôlés pas encore revenus. */
export const PROJECTION_AVANT_LES_RELEVES = 'La projection attend la lecture des relevés contrôlés du dossier.'
