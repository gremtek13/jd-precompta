// LA PROJECTION DE « MA SIMULATION » SUR UNE LECTURE PARTIELLE (RACLI-Q1 (A), réponse du cabinet du 28/11/2026). Une simulation
// calculée sur des recettes, des encaissements ou des cotisations lus en partie est PLAUSIBLE et trop basse, et le praticien n'a
// qu'un bandeau pour la mettre en doute : ses quatre chiffres se TAISENT donc, comme « Ma trésorerie » et « Mon analyse » dans le
// même cas — jamais 0, jamais un chiffre sous bandeau. Les repères annuels, eux, sont ce que le cabinet a saisi : ils restent
// affichés (« aucun repère » ne se dit toujours que d'une liste lue en entier, ClientSimulation.tsx).
//
// Un module PUR : ni base, ni horloge. Aux mots du client (le tutoiement, `MOTS_DU_CABINET`, projectionDeLaSimulation.test.ts).

import { formatDate } from './format'
import { estAuPluriel } from './pluriel'
import { desComptesNommes, duMois, lesComptesNommes, phraseDuDernierCouvert, type AttenteDuReleve, type AttenteParCompte } from './projectionAttendLeReleve'

/**
 * Le motif qui fait taire la projection, ou nul : celui de la première des lectures DONT ELLE SE CALCULE qui n'est pas entière
 * (les recettes, les cotisations, le relevé rapproché, les catégories, les ventilations, les virements groupés), puis celui du
 * dossier non lu (son statut de TVA et son modèle comptable décident du montant et de la date de chaque recette). Les repères
 * n'en sont pas. Chaque lecture passe son `motif`, nul SI ET SEULEMENT SI elle est entière (le contrat de `lireTout`).
 */
export function motifDeLaProjectionMuette(motifsDesLectures: readonly (string | null)[], motifDuDossier: string | null): string | null {
  return motifsDesLectures.find((m) => m !== null) ?? motifDuDossier
}

/** Dit à la place des quatre chiffres. */
export const PROJECTION_MUETTE = 'Ta projection ne s’affiche pas : une partie de tes données n’a pas pu être lue, et une projection '
  + 'faite sur une partie seulement serait trop basse. Recharge la page.'

/** La conséquence que dit le bandeau, la projection muette. */
export const CONSEQUENCE_DE_LA_PROJECTION_MUETTE =
  'Recharge la page : ta projection ne s’affiche pas tant qu’elles ne sont pas lues en entier. Tes repères annuels restent ci-dessous.'

/** La conséquence que dit le bandeau quand seuls les repères manquent : la projection, elle, est entière. */
export const CONSEQUENCE_DES_REPERES_PARTIELS = 'Recharge la page : il peut manquer des repères ci-dessous.'

/** SIM-COUV-Q1 (A), préparée le 24/12/2026 (lib/projectionAttendLeReleve.ts) : ce que « Ma simulation » dit à la place de ses quatre
 *  chiffres quand un mois écoulé de l'année n'est pas couvert par un relevé contrôlé. */
export function phraseDeLAttenteAuClient(attente: Extract<AttenteDuReleve, { etat: 'attend' }>): string {
  return `Ta simulation attend le relevé ${duMois(attente.mois, false)} : tant que ce mois n’est pas couvert par un relevé contrôlé, `
    + `tes recettes à ce jour seraient comptées trop bas, et ta projection avec elles. ${phraseDuDernierCouvert(attente.dernierCouvert)}`
}

/** SIM-COUV-Q1 (A), la précision du 24/12/2026 : le dossier n'a aucun relevé contrôlé — la projection se calcule, et le dit. */
export const SIMULATION_SANS_RELEVE_CONTROLE = 'Ton dossier n’a encore aucun relevé contrôlé : ta simulation compte ce qui est '
  + 'saisi, sans attendre le relevé, et compterait trop bas les recettes d’un relevé pas encore importé.'

/** SIM-COUV-Q2 (A), préparée le 25/12/2026, `PROJECTION_ATTEND_PAR_COMPTE_PREVUE` levé le 27/12/2026 (lib/projectionAttendLeReleve.ts) :
 *  la simulation se calcule, et nomme le ou les comptes qu'elle n'attend pas faute d'aucun relevé contrôlé. */
export function phraseDesComptesSansReleveAuClient(noms: readonly string[]): string {
  const p = estAuPluriel(noms.length)
  return `Ta simulation se calcule sans attendre ${lesComptesNommes(noms)}, qui ${p ? 'n’ont' : 'n’a'} encore aucun relevé contrôlé : `
    + `${p ? 'leurs' : 'ses'} recettes sont celles des mouvements déjà importés, et seraient comptées trop bas s’il en manquait.`
}

/** SIM-COUV-Q2 (B), écartée par le cabinet, SANS APPELANT : la simulation se tait, et nomme le compte qui la retient. */
export function phraseDeLAttenteNommeeAuClient(attente: Extract<AttenteParCompte, { etat: 'attend' }>): string {
  const p = estAuPluriel(attente.comptesSansReleve.length)
  return `Ta simulation attend le relevé ${duMois(attente.mois, false)} ${desComptesNommes(attente.comptesSansReleve)}, qui `
    + `${p ? 'n’ont' : 'n’a'} encore aucun relevé contrôlé : tant que ce mois n’est pas couvert, tes recettes à ce jour seraient comptées `
    + `trop bas, et ta projection avec elles. ${phraseDuDernierCouvert(attente.dernierCouvert)}`
}

/** SIM-MOIS-Q1 (A), tranchée le 27/12/2026 (lib/projectionAttendLeReleve.ts, `dernierJourCouvertDeLaProjection`) : ce que « Ma
 *  simulation » dit sous son titre, la borne posée — jusqu'à quel jour elle compte, et pourquoi. Le tutoiement. */
export function phraseDeLaBorneAuClient(annee: number, jusquAu: string, moisCouverts: number, projetee: boolean): string {
  if (jusquAu < `${annee}-01-01`) {
    return `Aucun jour de ${annee} n’est encore couvert par un relevé contrôlé : ta projection s’affichera avec le relevé de janvier.`
  }
  if (!projetee) {
    return `Moins d’un mois de ${annee} est couvert par un relevé contrôlé (jusqu’au ${formatDate(jusquAu)}) : ta projection `
      + 's’affichera à la fin janvier.'
  }
  return `D’après les ${moisCouverts.toFixed(1).replace('.', ',')} mois du 1er janvier au ${formatDate(jusquAu)}, le dernier jour `
    + 'couvert par un relevé contrôlé, ramenés à 12 mois — une règle simple, pas une prévision fine. Ce qui est encaissé ou payé '
    + 'après ce jour attend son relevé.'
}

/** Le libellé des recettes « à ce jour » de « Ma simulation » : au jour de la borne quand elle tombe dans l'année, sinon celui
 *  d'hier. */
export function aCeJourOuALaBorne(annee: number, jusquAu: string | null): string {
  return jusquAu === null || jusquAu < `${annee}-01-01` ? 'à ce jour' : `au ${formatDate(jusquAu)}`
}
