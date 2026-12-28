import { ajouterJours, formatDate } from './format'
import { couvertureDesMois, libelleDuMois, moisEnMots, moisRecusDuReleve, type CompteCouvert, type CouvertureDuMois } from './hausseDuChiffreDAffaires'
import { estAuPluriel, enumererAuPlus } from './pluriel'
import { PROJECTION_ATTEND_PAR_COMPTE_PREVUE } from './projectionAttendLeReleveDrapeau'
import { compteAttenduLeMois } from './releveParCompte'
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
    + `${phraseDuDernierCouvert(attente.dernierCouvert)} Importez le relevé de ce mois dans l’onglet Banque, avec son solde. S’il y est `
    // estimation-tab#1 (relecture adverse du 26/12/2026) : un relevé importé sans son solde, ou sans contrôle, ne couvre aucun jour, et
    // la carte « Un relevé ne tient plus » ne le montre pas — elle ne juge que les relevés contrôlés.
    + 'déjà, importé sans son solde ou sans contrôle, il ne couvre aucun jour : réimportez-le avec son solde, ou importez ce relevé en PDF '
    + 'ou en OFX contrôlé. S’il y est déjà contrôlé, la carte « Un relevé ne tient plus depuis son import » dit pourquoi il ne compte pas.'
}

/** L'onglet Estimation, le dossier sans aucun relevé contrôlé : la projection se calcule, et la phrase dit qu'elle n'attend rien. */
export const PROJECTION_SANS_RELEVE_CONTROLE = 'Le dossier n’a encore aucun relevé bancaire contrôlé : la projection se calcule sur ce '
  + 'qui est saisi, sans attendre le relevé, et compterait trop bas les recettes qu’un relevé non importé apporterait.'

/** L'onglet Estimation, les relevés contrôlés lus en partie ou refusés : la projection est suspendue. */
export const PROJECTION_SANS_RELEVES_LUS = 'La projection attend les relevés contrôlés du dossier, qui n’ont pas pu être lus en entier.'

/** L'onglet Estimation, les relevés contrôlés pas encore revenus. */
export const PROJECTION_AVANT_LES_RELEVES = 'La projection attend la lecture des relevés contrôlés du dossier.'

// ── SIM-COUV-Q2 : l'attente compte par compte (préparée le 25/12/2026, `PROJECTION_ATTEND_PAR_COMPTE_PREVUE` levé le 27/12/2026) 
//
// LE DÉFAUT. `premierJourControle` est celui du DOSSIER, tous comptes : le principal contrôlé de janvier à juin 2027, un second compte
// qui a des mouvements mais aucun relevé contrôlé, et `attenteDuReleve('2027-07-15', …)` rend « attend janvier », « aucun mois n'est
// encore couvert » — le second compte attend chaque mois depuis son premier mouvement (`compteAttenduLeMois`), qu'aucun relevé ne
// couvrira jamais s'il ne se contrôle pas (un CSV sans solde). Les deux écrans se taisent toute l'année, à tort pour le principal ;
// la phrase ment (le principal est couvert jusqu'à juin). Même impasse, en miroir : un principal sans relevé contrôlé, un second
// compte contrôlé ; un compte ajouté (`ouvert_le`) qui n'a pas encore son premier relevé contrôlé.
//
// LA RÈGLE (A), TRANCHÉE PAR LE CABINET LE 27/12/2026. La précision du 24/12/2026 (« rien n'attend avant le premier relevé contrôlé ») vaut
// COMPTE PAR COMPTE : un compte n'est attendu qu'à partir du mois de SON premier relevé contrôlé cohérent (le mois s'il commence le
// 1er, sinon le suivant), et seulement les mois où il attend un relevé (`compteAttenduLeMois` : ouverture, clôture) ; un compte qui
// n'a aucun relevé contrôlé n'est pas attendu, et l'écran le NOMME quand il attendait un mois écoulé de l'année ; sans aucun relevé
// contrôlé sur aucun compte, `sans_releve`, comme hier. Le prix, dit : les mois d'un second compte d'avant son premier relevé contrôlé
// ne s'attendent plus — un faux bas sur ce compte-là redevient possible, et la phrase le dit.
//
// LA VARIANTE (B), écartée par le cabinet, écrite sans appelant : la règle du dossier d'hier (se taire), mais nommer le compte sans relevé contrôlé qui
// attend le mois manquant, et dire le dernier mois que les AUTRES comptes couvrent (`attenteNommeeParCompte`).

/** Un compte bancaire pour l'attente compte par compte : son nom (nul pour un dossier à un compte), le premier jour qu'un de SES
 *  relevés contrôlés cohérents couvre (nul s'il n'en a aucun), les mois où il attend un relevé, et ceux que ses relevés reçoivent. */
export interface CompteDeLaProjection {
  nom: string | null
  premierJourControle: string | null
  attendu: (mois: string) => boolean
  recu: (mois: string) => boolean
  /** SIM-MOIS-Q1 (A) : la couverture d'un mois par ce compte (`couvertureDesMois`, la règle de « Mon année »), nulle s'il ne
   *  l'attend pas. */
  couverture: (mois: string) => CouvertureDuMois | null
}

/** Les comptes de l'attente, tirés des comptes couverts (`comptesCouverts`) et de leurs noms : la règle de « Mon année »
 *  (`moisRecusDuReleve`, `compteAttenduLeMois`) jouée compte par compte, jamais recopiée. Le premier jour contrôlé suit la règle du
 *  dossier (`lireLesMoisRecusDuReleve`) : un contrôle cohérent qui dit ses deux bornes. */
export function comptesDeLaProjection(comptes: readonly (CompteCouvert & { nom: string | null })[]): CompteDeLaProjection[] {
  return comptes.map((c) => {
    const debuts = c.controles.filter((k) => k.coherent && k.periode_debut != null && k.periode_fin !== null)
      .map((k) => k.periode_debut as string).sort()
    const couverture = couvertureDesMois([c])
    return {
      nom: c.nom,
      premierJourControle: debuts[0] ?? null,
      attendu: (mois) => compteAttenduLeMois(c, mois),
      recu: moisRecusDuReleve([c]),
      couverture: (mois) => couverture(mois)[0] ?? null,
    }
  })
}

/** L'attente, et les comptes qu'elle nomme : sous (A), ceux qu'elle n'attend pas faute d'aucun relevé contrôlé ; sous (B), ceux qui
 *  attendent le mois manquant sans aucun relevé contrôlé. Vide sous la règle d'hier. */
export type AttenteParCompte = AttenteDuReleve & { comptesSansReleve: readonly string[] }

/** Les mois écoulés de l'année du jour (de janvier au mois qui précède celui du jour). */
function moisEcoules(aujourdHui: string): string[] {
  const annee = aujourdHui.slice(0, 4)
  const moisDuJour = Number(aujourdHui.slice(5, 7))
  return Array.from({ length: moisDuJour - 1 }, (_, i) => `${annee}-${String(i + 1).padStart(2, '0')}`)
}

/** Ce que les comptes qui ont un relevé contrôlé attendent et reçoivent, chacun depuis son premier mois attendu. */
function couvertureDesComptesControles(avec: readonly CompteDeLaProjection[]) {
  const depuis = new Map(avec.map((c) => [c, premierMoisAttendu(c.premierJourControle as string)]))
  const attendants = (mois: string) => avec.filter((c) => mois >= (depuis.get(c) as string) && c.attendu(mois))
  return {
    manque: (mois: string) => { const a = attendants(mois); return a.length > 0 && !a.every((c) => c.recu(mois)) },
    couvert: (mois: string) => { const a = attendants(mois); return a.length > 0 && a.every((c) => c.recu(mois)) },
  }
}

function dernierMoisCouvert(aujourdHui: string, couvert: (mois: string) => boolean): string | null {
  let mois = moisPrecedent(aujourdHui.slice(0, 7))
  for (let i = 0; i < MOIS_REMONTES; i++, mois = moisPrecedent(mois)) if (couvert(mois)) return mois
  return null
}

/**
 * (A) L'attente compte par compte : en trésorerie, à partir de février, le premier mois écoulé qu'un compte qui a un relevé contrôlé
 * attend (depuis son premier) sans le recevoir, et le dernier mois que ces comptes couvrent ; les comptes sans aucun relevé contrôlé
 * qui attendaient un mois écoulé, nommés ; `sans_releve` quand aucun compte n'a de relevé contrôlé.
 */
export function attenteDuReleveParCompte(
  aujourdHui: string, modeComptable: ModeComptable, comptes: readonly CompteDeLaProjection[],
): AttenteParCompte {
  if (modeComptable !== 'tresorerie') return { etat: 'libre', comptesSansReleve: [] }
  const ecoules = moisEcoules(aujourdHui)
  if (ecoules.length === 0) return { etat: 'libre', comptesSansReleve: [] }
  const avec = comptes.filter((c) => c.premierJourControle !== null)
  if (avec.length === 0) return { etat: 'sans_releve', comptesSansReleve: [] }
  const comptesSansReleve = comptes.flatMap((c) => (c.premierJourControle === null && c.nom !== null && ecoules.some(c.attendu) ? [c.nom] : []))
  const { manque, couvert } = couvertureDesComptesControles(avec)
  const manquant = ecoules.find(manque)
  if (manquant === undefined) return { etat: 'libre', comptesSansReleve }
  return { etat: 'attend', mois: manquant, dernierCouvert: dernierMoisCouvert(aujourdHui, couvert), comptesSansReleve }
}

/**
 * (B), SANS APPELANT : la règle du dossier d'hier (`attenteDuReleve`), qui se tait ; mais quand le mois manquant est attendu par un
 * compte qui n'a aucun relevé contrôlé, elle le nomme, et le dernier mois couvert est celui des AUTRES comptes (ceux qui ont un relevé
 * contrôlé), au lieu de « aucun mois n'est encore couvert ».
 */
export function attenteNommeeParCompte(
  aujourdHui: string, modeComptable: ModeComptable, recu: (mois: string) => boolean, premierJourControle: string | null,
  comptes: readonly CompteDeLaProjection[],
): AttenteParCompte {
  const hier = attenteDuReleve(aujourdHui, modeComptable, recu, premierJourControle)
  if (hier.etat !== 'attend') return { ...hier, comptesSansReleve: [] }
  const comptesSansReleve = comptes.flatMap((c) => (c.premierJourControle === null && c.nom !== null && c.attendu(hier.mois) ? [c.nom] : []))
  if (comptesSansReleve.length === 0) return { ...hier, comptesSansReleve }
  const { couvert } = couvertureDesComptesControles(comptes.filter((c) => c.premierJourControle !== null))
  return { ...hier, dernierCouvert: dernierMoisCouvert(aujourdHui, couvert), comptesSansReleve }
}

/** Ce que les deux écrans lisent : baissé, la règle du dossier d'hier, à l'octet (aucun compte nommé) ; levé, la règle (A). */
export function attenteDeLaProjection(
  aujourdHui: string, modeComptable: ModeComptable,
  lecture: { recu: (mois: string) => boolean; premierJourControle: string | null; parCompte: readonly CompteDeLaProjection[] },
): AttenteParCompte {
  if (!PROJECTION_ATTEND_PAR_COMPTE_PREVUE) {
    return { ...attenteDuReleve(aujourdHui, modeComptable, lecture.recu, lecture.premierJourControle), comptesSansReleve: [] }
  }
  return attenteDuReleveParCompte(aujourdHui, modeComptable, lecture.parCompte)
}

/** « le compte « Livret » », « les comptes « A » et « B » » : six noms au plus, puis le reste compté. */
export function lesComptesNommes(noms: readonly string[]): string {
  const dits = enumererAuPlus(noms.map((n) => `« ${n} »`), 6)
  return estAuPluriel(noms.length) ? `les comptes ${dits}` : `le compte ${dits}`
}

/** « du compte « Livret » », « des comptes « A » et « B » » : la forme contractée, après « le relevé de janvier ». */
export function desComptesNommes(noms: readonly string[]): string {
  return lesComptesNommes(noms).replace(/^le /, 'du ').replace(/^les /, 'des ')
}

/** (A), au cabinet : la projection se calcule, et dit le ou les comptes qu'elle n'attend pas. */
export function phraseDesComptesSansReleveAuCabinet(noms: readonly string[]): string {
  const p = estAuPluriel(noms.length)
  return `La projection se calcule sans attendre ${lesComptesNommes(noms)}, qui ${p ? 'n’ont' : 'n’a'} encore aucun relevé contrôlé : `
    + `${p ? 'leurs' : 'ses'} recettes à ce jour sont celles des mouvements déjà importés, et seraient comptées trop bas s’il en manquait. `
    + `Un premier relevé contrôlé de ${p ? 'chacun' : 'ce compte'}, importé avec son solde dans l’onglet Banque, `
    + `${p ? 'les fera' : 'le fera'} attendre comme les autres.`
}

/** (B), au cabinet, sans appelant : la projection se tait, et nomme le compte qui la retient. */
export function phraseDeLAttenteNommeeAuCabinet(attente: Extract<AttenteParCompte, { etat: 'attend' }>): string {
  const p = estAuPluriel(attente.comptesSansReleve.length)
  return `La projection attend le relevé ${duMois(attente.mois, true)} ${desComptesNommes(attente.comptesSansReleve)}, qui `
    + `${p ? 'n’ont' : 'n’a'} encore aucun relevé contrôlé : tant que ce mois n’est pas couvert, les recettes à ce jour seraient comptées `
    + `trop bas, et la projection avec elles. ${attente.dernierCouvert === null ? phraseDuDernierCouvert(null)
      : `Les autres comptes sont couverts jusqu’à ${libelleDuMois(attente.dernierCouvert)}.`} Importez un relevé de `
    + `${p ? 'ces comptes' : 'ce compte'} avec son solde dans l’onglet Banque.`
}

// ── SIM-MOIS-Q1 (A), tranchée par le cabinet le 27/12/2026 : la projection annualise jusqu'au dernier jour couvert ─────────────
//
// LE DÉFAUT. « Ma simulation » et la projection de l'Estimation annualisaient les recettes du 1er janvier au JOUR MÊME. En
// trésorerie, le mois en cours n'a aucune recette tant que son relevé n'est pas importé (SIM-COUV-Q1 n'attend que les mois
// ÉCOULÉS) : le 28 février, janvier importé (10 000 €), février sans relevé, 10 000 € divisés par 1,93 mois projetaient 62 000 €
// au lieu de 120 000 €. Le même biais revenait chaque mois, plus faible à mesure que l'année avance.
//
// LA RÈGLE. La projection compte et annualise jusqu'au DERNIER JOUR COUVERT par un relevé contrôlé : la fin du dernier mois reçu,
// ou, dans le mois en cours, le jour du dernier solde lu — sur CHAQUE compte qui attend le mois en cours (depuis son premier relevé
// contrôlé, la règle de SIM-COUV-Q2), le plus petit des jours ; jamais après le jour même. Les mois écoulés sont déjà reçus quand
// la projection se calcule (sinon elle attend, `attenteDeLaProjection`) : la borne ne se cherche que dans le mois en cours. Un
// compte qui n'attend pas ce mois (clos avant, ouvert après le jour, ou contrôlé pour la première fois plus tard) ne borne rien ; un
// compte couvert jusqu'à son dernier jour attendu (sa clôture dans le mois, ou un solde daté après le jour) non plus. Nulle — la
// projection d'hier, jusqu'au jour même — en engagement (la facture fait le chiffre d'affaires) et sans aucun relevé contrôlé
// (`sans_releve`, la phrase d'hier le dit). Les deux écrans disent la date sous le chiffre.

/**
 * SIM-MOIS-Q1 (A) : le dernier jour jusqu'auquel la projection compte et annualise (AAAA-MM-JJ, au plus le jour donné), ou nul — la
 * projection jusqu'au jour même — en engagement et quand aucun compte n'a de relevé contrôlé. Peut tomber avant le 1er janvier (en
 * janvier, le relevé du mois pas encore là) : rien de l'année n'est couvert.
 */
export function dernierJourCouvertDeLaProjection(
  aujourdHui: string, modeComptable: ModeComptable, comptes: readonly CompteDeLaProjection[],
): string | null {
  if (modeComptable !== 'tresorerie') return null
  const avec = comptes.filter((c) => c.premierJourControle !== null)
  if (avec.length === 0) return null
  const mois = aujourdHui.slice(0, 7)
  let jour = aujourdHui
  for (const c of avec) {
    if (mois < premierMoisAttendu(c.premierJourControle as string)) continue
    const k = c.couverture(mois)
    // Un compte qui n'attend ce mois qu'après le jour même (ouvert plus tard) rend une veille qui ne le précède pas : rien ne se borne.
    if (k === null) continue
    const borne = k.fin === null ? ajouterJours(k.du, -1) : k.fin >= k.au ? aujourdHui : k.fin
    if (borne < jour) jour = borne
  }
  return jour
}

/** Ce que l'onglet Estimation dit sous le titre de sa projection, la borne posée (le cabinet, vouvoyé) : le nombre de mois couverts,
 *  le dernier jour couvert, et ce qui reste à importer. `moisCouverts` et `jusquAu` sont ceux que rend `projectionAnnuelle`. */
export function phraseDeLaBorneAuCabinet(annee: number, jusquAu: string, moisCouverts: number, projetee: boolean): string {
  if (jusquAu < `${annee}-01-01`) {
    return `Aucun jour de ${annee} n’est encore couvert par un relevé contrôlé : la projection attend le relevé de janvier.`
  }
  if (!projetee) {
    return `Moins d’un mois de ${annee} est couvert par un relevé contrôlé (jusqu’au ${formatDate(jusquAu)}) : la projection attend `
      + 'la fin janvier.'
  }
  return `D’après les ${moisCouverts.toFixed(1).replace('.', ',')} mois du 1er janvier au ${formatDate(jusquAu)}, dernier jour couvert `
    + 'par un relevé contrôlé sur chaque compte bancaire attendu, ramenés à 12 mois — une règle simple, pas une prévision fine. Ce qui '
    + 'est encaissé ou payé après ce jour attend son relevé.'
}

/** Le libellé d'un montant « à date » de la projection : au jour de la borne quand elle tombe dans l'année, sinon celui d'hier. */
export function aLaDateDeLaBorne(annee: number, jusquAu: string | null): string {
  return jusquAu === null || jusquAu < `${annee}-01-01` ? 'à date' : `au ${formatDate(jusquAu)}`
}

// ── estimation-tab#2 (relecture adverse du 26/12/2026) : le repère calculé d'une année dont un mois n'est pas couvert ───────────
//
// LE DÉFAUT. « Calculer CA + cotisations » grave le chiffre d'affaires d'une année tel que les moteurs le comptent : en trésorerie,
// à la date du mouvement qui paie. Un mois de cette année que le relevé ne couvre pas n'a aucune recette, et le repère se grave trop
// bas, sans un mot. LA CORRECTION, un AVERTISSEMENT, jamais un refus (ce que doit valoir le repère reste au cabinet) : nommer, avant
// le clic, les mois FINIS de l'année à calculer que la règle de la projection attend sans les recevoir — compte par compte depuis le
// premier relevé contrôlé de chacun, le drapeau de SIM-COUV-Q2 levé ; sinon depuis le premier relevé contrôlé du dossier. Rien en
// engagement (la facture fait le chiffre d'affaires), ni sans aucun relevé contrôlé (la règle n'attend rien), ni pour le mois en
// cours ou un mois à venir (pas fini).

/** Les mois finis de `annee` (AAAA-MM, dans l'ordre) que la règle de la projection attend sans les recevoir, au jour donné. */
export function moisNonRecusDeLAnnee(
  annee: number, aujourdHui: string, modeComptable: ModeComptable,
  lecture: { recu: (mois: string) => boolean; premierJourControle: string | null; parCompte: readonly CompteDeLaProjection[] },
): string[] {
  if (modeComptable !== 'tresorerie') return []
  const moisDuJour = aujourdHui.slice(0, 7)
  const finis = Array.from({ length: 12 }, (_, i) => `${annee}-${String(i + 1).padStart(2, '0')}`).filter((m) => m < moisDuJour)
  if (!PROJECTION_ATTEND_PAR_COMPTE_PREVUE) {
    if (lecture.premierJourControle === null) return []
    const depuis = premierMoisAttendu(lecture.premierJourControle)
    return finis.filter((m) => m >= depuis && !lecture.recu(m))
  }
  const avec = lecture.parCompte.filter((c) => c.premierJourControle !== null)
  if (avec.length === 0) return []
  const { manque } = couvertureDesComptesControles(avec)
  return finis.filter(manque)
}

/** L'avertissement de l'onglet Estimation sous « Calculer CA + cotisations » (le cabinet, vouvoyé), ou rien quand tout est couvert. */
export function phraseDesMoisNonRecusDuRepere(annee: number, mois: readonly string[]): string | null {
  if (mois.length === 0) return null
  const p = estAuPluriel(mois.length)
  return `${p ? 'Des mois' : 'Un mois'} de ${annee} ${p ? 'ne sont' : 'n’est'} pas ${p ? 'couverts' : 'couvert'} par un relevé contrôlé `
    + `(${moisEnMots(mois)}) : ${p ? 'leurs' : 'ses'} recettes ne se comptent pas, et un repère calculé maintenant serait enregistré `
    + `trop bas. Importez ${p ? 'ces relevés' : 'ce relevé'} dans l’onglet Banque avant de calculer, ou saisissez à la main les `
    + 'chiffres de la 2035 déposée.'
}
