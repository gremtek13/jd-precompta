import { dateAParis, formatDate } from './format'
import { centimesDeLaLigneRemisee } from './remiseParLigne'
import type { TypeClient } from './types'

// RELANCER SES CLIENTS (espace client, étape C5 de la ligne 51.5 ; MEG3-Q3, « oui » du cabinet) — la règle et les mots,
// sans aucune lecture : une facture EN RETARD, la date de sa dernière relance DÉDUITE du journal des e-mails (rien de
// neuf ne se stocke pour elle), et les pénalités de retard et l'indemnité forfaitaire CALCULÉES pour être montrées,
// jamais facturées seules. L'e-mail lui-même part de `send-email` (le modèle « relance_facture »), sur un clic.
//
// LES SOURCES (Légifrance, lues le 06/11/2026) :
// - C. com., art. L441-10, II (en vigueur depuis le 26/04/2019) : les pénalités sont « exigibles le jour suivant la date
//   de règlement figurant sur la facture » ; « sauf disposition contraire qui ne peut toutefois fixer un taux inférieur à
//   trois fois le taux d'intérêt légal, ce taux est égal au taux d'intérêt appliqué par la Banque centrale européenne à
//   son opération de refinancement la plus récente majoré de 10 points de pourcentage » ; « le taux applicable pendant le
//   premier semestre de l'année concernée est le taux en vigueur au 1er janvier », celui du second « au 1er juillet ».
//   Art. D441-5 : l'indemnité forfaitaire pour frais de recouvrement, 40 euros.
// - C. commande publique, art. R2192-31 : un acheteur public doit des intérêts moratoires au taux de la BCE « en vigueur
//   au premier jour du semestre de l'année civile au cours duquel les intérêts moratoires ont commencé à courir, majoré de
//   huit points de pourcentage », du lendemain de l'expiration du délai de paiement à la mise en paiement incluse ; art.
//   D2192-35 : l'indemnité forfaitaire, 40 euros. Un organisme public n'est donc pas une entreprise : sa règle est la
//   sienne, et le taux qu'une facture stipule ne la change pas.
// - Un particulier ne doit ni l'un ni l'autre : ces textes ne visent que des professionnels et des acheteurs publics.
//
// UN TAUX ANNUEL SE COMPTE SUR 365 JOURS, année bissextile comprise (aucun texte ne dit l'autre) ; les pénalités se
// calculent sur le TTC qui reste dû (ni encaissé ni crédité par un avoir), en centimes entiers, arrondies une fois au
// centime, le demi vers le haut.

/**
 * Le bouton « Relancer », les pastilles « En retard » et « Relancée le … » : levé le 08/11/2026, `send-email` v11 en
 * production depuis le commit c17dbe5 (sa constante `RELANCES_EN_BASE` levée) ; la migration `relances_des_factures` l'est
 * depuis le 07/11/2026 (supabase/schema/20261107163303_relances_des_factures.sql). L'ordre — la migration, puis le
 * déploiement, puis ce drapeau — reste gardé par `relancesHttp.test.ts`, qui refuse le drapeau levé sur une fonction qui
 * refuserait la relance. L'état d'avant (baissé) reste éprouvé : l'écran des factures le joue par un accesseur.
 */
export const RELANCES_EXPORTEES = true

/** Le type d'une ligne du journal des e-mails (`emails_envoyes.type`) que laisse une relance de facture. */
export const TYPE_RELANCE_FACTURE = 'relance_facture'

// ── Le taux de la BCE, semestre par semestre ────────────────────────────────────────────────────────────────────────
// Le taux des opérations principales de refinancement (taux fixe) EN VIGUEUR au 1er janvier (S1) et au 1er juillet (S2),
// en centièmes de point. Source : Banque centrale européenne, « Key ECB interest rates »,
// https://www.ecb.europa.eu/stats/policy_and_exchange_rates/key_ecb_interest_rates/html/index.en.html, lue le
// 06/11/2026 ; chaque valeur s'y lit à la date d'effet citée. Un semestre absent n'est PAS deviné : le calcul le demande
// (`taux_manquant`). Le 1er janvier 2027 n'est pas encore venu : le taux de 2,65 % en vigueur depuis le 16/09/2026 peut
// encore changer avant lui, et 2027-S1 n'entrera qu'une fois ce jour passé, relu sur la même page.
export const TAUX_REFINANCEMENT_BCE: Readonly<Record<string, number>> = Object.freeze({
  '2023-S1': 250, // 2,50 %, en vigueur depuis le 21/12/2022
  '2023-S2': 400, // 4,00 %, depuis le 21/06/2023
  '2024-S1': 450, // 4,50 %, depuis le 20/09/2023
  '2024-S2': 425, // 4,25 %, depuis le 12/06/2024
  '2025-S1': 315, // 3,15 %, depuis le 18/12/2024
  '2025-S2': 215, // 2,15 %, depuis le 11/06/2025
  '2026-S1': 215, // 2,15 %, depuis le 11/06/2025
  '2026-S2': 240, // 2,40 %, depuis le 17/06/2026
})

/** L'indemnité forfaitaire pour frais de recouvrement, en centimes (C. com., art. D441-5 ; C. commande publique, D2192-35). */
export const INDEMNITE_FORFAITAIRE_CENTIMES = 4000

// ── Le calendrier civil ─────────────────────────────────────────────────────────────────────────────────────────────
const JOUR_MS = 86_400_000
const DATE_CIVILE = /^(\d{4})-(\d{2})-(\d{2})$/

function enJours(date: string): number {
  const m = DATE_CIVILE.exec(date)
  if (!m) throw new Error(`date civile attendue : ${date}`)
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / JOUR_MS
}

function enDate(jours: number): string {
  const d = new Date(jours * JOUR_MS)
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
}

/** Le semestre d'une date civile : « 2026-S1 » du 1er janvier au 30 juin, « 2026-S2 » ensuite. */
export function semestreDe(date: string): string {
  return `${date.slice(0, 4)}-S${Number(date.slice(5, 7)) <= 6 ? 1 : 2}`
}

/** Le dernier jour du semestre d'une date civile. */
function finDuSemestre(date: string): string {
  return `${date.slice(0, 4)}-${Number(date.slice(5, 7)) <= 6 ? '06-30' : '12-31'}`
}

// ── La facture en retard ─────────────────────────────────────────────────────────────────────────────────────────────
export type RetardDeLaFacture =
  | { etat: 'en_retard'; jours: number; resteCentimes: number }
  | { etat: 'a_jour' }
  | { etat: 'illisible'; raison: string }

/**
 * Une facture est EN RETARD au jour de Paris `aujourdHui` quand elle est validée, que ce n'est pas un avoir, que son
 * échéance est passée — le lendemain de l'échéance est le premier jour de retard (L441-10, II) — et qu'il en reste dû.
 * `resteCentimes` est le TTC ni encaissé ni crédité, nul quand l'appelant ne l'a pas lu en entier : rien ne s'affirme
 * alors, ni « en retard » ni « à jour ».
 */
export function retardDeLaFacture(
  facture: { statut: string; type: string; date_echeance: string | null },
  resteCentimes: number | null,
  aujourdHui: string,
): RetardDeLaFacture {
  if (facture.statut !== 'validee' || facture.type !== 'facture' || facture.date_echeance == null) return { etat: 'a_jour' }
  const jours = enJours(aujourdHui) - enJours(facture.date_echeance)
  if (jours <= 0) return { etat: 'a_jour' }
  if (resteCentimes == null) return { etat: 'illisible', raison: 'Les encaissements de la facture ne sont pas lus en entier : son retard ne se dit pas.' }
  return resteCentimes > 0 ? { etat: 'en_retard', jours, resteCentimes } : { etat: 'a_jour' }
}

// ── DÉBUT COPIE resteDuDeLaFacture ───────────────────────────────────────────────────────────────────────────────────
// Ce bloc est recopié AU CARACTÈRE PRÈS dans send-email, qui relit le reste dû avant de relancer (C5-Q4, « oui » du
// cabinet du 08/11/2026) : une facture soldée ne se relance pas, et l'e-mail dit ce qu'il en reste dû. Il lit
// `centimesDeLaLigneRemisee`, du bloc remiseParLigne (qui lit lui-même `calculerLigne`, du bloc montantsFacture), que
// send-email recopie aussi. resteDuDeLaFactureCopie.test.ts compare la copie à celui-ci, l'exécute seule avec ces deux
// blocs-là, et confronte les deux au calcul de l'onglet Factures (`resteAEncaisser`, moins `dejaCredite`), sur une
// batterie dont des lignes portent une remise (RL5 bis, 09/12/2026).
/** Une ligne de la facture, telle que la base la garde ; sa remise, quand la lecture l'a rendue (nulle ou absente : aucune). */
export interface LigneDuReste {
  quantite: number
  prix_unitaire_ht: number
  taux_tva: number
  remise_centimes?: number | null
}

/** Un encaissement du registre de la facture : les contre-passations y sont, en négatif. */
export interface EncaissementDuReste {
  montant: number
  retire_le: string | null
}

/** Un avoir validé qui cite la facture : son TTC est stocké négatif. */
export interface AvoirDuReste {
  montant_ttc: number
}

export interface ResteDuDeLaFacture {
  ttcCentimes: number
  resteCentimes: number
}

/**
 * Le TTC d'une facture et ce qu'il en reste dû — ni encaissé ni crédité par un avoir —, en centimes entiers : le TTC de
 * chaque ligne au centime (le HT net de sa remise, puis la TVA sur ce net — le calcul de la base, `centimes_ligne_remisee` ;
 * sans remise, celui d'hier), moins les encaissements non retirés, NETS des contre-passations,
 * moins ce que les avoirs ont crédité. Null si une valeur n'est pas un nombre fini : rien ne s'en affirme.
 */
export function resteDuDeLaFacture(
  lignes: readonly LigneDuReste[],
  encaissements: readonly EncaissementDuReste[],
  avoirs: readonly AvoirDuReste[],
): ResteDuDeLaFacture | null {
  let ttcCentimes = 0
  for (const l of lignes) {
    // Une facture relancée n'est jamais un avoir : le sens du document est celui qu'elle enregistre.
    const c = centimesDeLaLigneRemisee(l.quantite, l.prix_unitaire_ht, l.taux_tva, false, l.remise_centimes ?? null)
    if (!Number.isFinite(c.ht) || !Number.isFinite(c.tva)) return null
    ttcCentimes += c.ht + c.tva
  }
  let encaisseCentimes = 0
  for (const e of encaissements) {
    if (e.retire_le != null) continue
    if (!Number.isFinite(e.montant)) return null
    encaisseCentimes += Math.round(e.montant * 100)
  }
  let crediteCentimes = 0
  for (const a of avoirs) {
    if (!Number.isFinite(a.montant_ttc)) return null
    crediteCentimes += Math.round(-a.montant_ttc * 100)
  }
  return { ttcCentimes, resteCentimes: ttcCentimes - encaisseCentimes - crediteCentimes }
}
// ── FIN COPIE resteDuDeLaFacture ─────────────────────────────────────────────────────────────────────────────────────

// ── « Relancée le … », déduit du journal ────────────────────────────────────────────────────────────────────────────
/** Une ligne du journal des e-mails, telle que la lecture des relances la rend. */
export interface RelanceJournalisee {
  facture_id: string | null
  created_at: string
  /** Vrai quand Resend n'a pas dit si l'e-mail est parti (`emails_envoyes.issue_inconnue`, MAIL-ISSUE-Q1) ; absent : parti. */
  issue_inconnue?: boolean
}

/** La dernière relance de la facture : son jour de Paris, et si son issue est inconnue ; nulle si le journal n'en porte aucune. */
export function derniereRelanceEtSonIssue(
  journal: readonly RelanceJournalisee[], factureId: string,
): { jour: string; issueInconnue: boolean } | null {
  let derniere: RelanceJournalisee | null = null
  for (const l of journal) {
    if (l.facture_id !== factureId) continue
    if (derniere === null || Date.parse(l.created_at) > Date.parse(derniere.created_at)) derniere = l
  }
  return derniere === null ? null : { jour: dateAParis(derniere.created_at), issueInconnue: derniere.issue_inconnue === true }
}

/** Le jour de Paris de la dernière relance de la facture, ou nul si le journal n'en porte aucune. */
export function derniereRelance(journal: readonly RelanceJournalisee[], factureId: string): string | null {
  return derniereRelanceEtSonIssue(journal, factureId)?.jour ?? null
}

// UNE RELANCE À L'ISSUE INCONNUE SE DIT (MAIL-ISSUE-Q2 (A), réponse du cabinet du 27/12/2026) : quand Resend n'a pas dit si
// l'e-mail est parti, `send-email` note la ligne du journal « issue inconnue » (la n° 51) ; l'écran disait « Relancée le … »
// comme pour un envoi parti. « Relancée » reste — le côté prudent, qui évite un second envoi —, et l'issue se dit à côté :
// l'écran n'affirme pas plus que ce que l'application sait.
/** « Relancée le JJ/MM/AAAA », suivi de « (issue inconnue) » quand Resend n'a pas dit si la relance est partie. */
export function relanceDite(relance: { jour: string; issueInconnue: boolean }): string {
  return `Relancée le ${formatDate(relance.jour)}${relance.issueInconnue ? ' (issue inconnue)' : ''}`
}

// ── Le taux que la facture a figé ────────────────────────────────────────────────────────────────────────────────────
export type TauxDeLaFacture =
  | { origine: 'facture'; centiemes: number }
  | { origine: 'loi'; motif: 'conditions_non_figees' | 'aucun_texte' | 'renvoi_a_la_loi' | 'texte_illisible' }

const POURCENTAGE = /(\d{1,3}(?:[.,]\d+)?)\s*(?:%|pour\s*cent\b)/giu
// Un taux qui se lit SANS DEVINER est un nombre en pour cent, seul, qu'aucun mot ne rapporte à un autre taux.
const AUTRE_TAUX = /banque\s+centrale|\bbce\b|refinancement|l[ée]gal|\bfois\b|\bpoints?\b|major[ée]|euribor|\+/iu
// Un taux rapporté à une autre période que l'année (« 1,5 % par mois », « 0,05 % par jour ») : le calcul compte un taux
// ANNUEL (365 jours) ; le convertir serait deviner (au prorata ou composé ?), le lire tel quel le diviserait par douze ou
// par 365. Le texte ne se lit donc pas, et l'écran le cite. « Le jour suivant » (l'exigibilité, L441-10) n'en est pas une.
const AUTRE_PERIODE = /(?:\bpar|\/|\bchaque|\btou(?:s|tes)\s+les)\s*(?:mois|jours?|semaines?|quinzaines?|trimestres?|semestres?)\b|\bmensuel|\bjournali|\bquotidien|\bhebdomadaire|\btrimestriel|\bsemestriel/iu
// « Par jour de retard », « pour chaque jour de retard » disent comment le RETARD se compte, pas la période du taux, quand le taux
// est lui-même dit annuel, collé au pourcentage (« 12 % l’an », « 12 % par an », « 12 % annuels ») ou par « taux annuel »
// (jourc-22#1) : ces mots-là seuls s'écartent avant de juger la période ; une « base annuelle » ne suffit pas (« 0,05 % par jour
// de retard, sur une base annuelle » reste illisible). Un taux sans unité n'est pas jugé ici (RELANCE-UNITE-Q1, au cabinet).
const TAUX_DIT_ANNUEL = /\d\s*(?:%|pour\s*cent\b)\s*(?:l[’']\s*an\b|par\s+an\b|annuel)|\btaux\s+annuel\b/iu
const PERIODE_DU_RETARD = /(?:\bpar|\bchaque|\btou(?:s|tes)\s+les)\s*(?:jours?|mois|semaines?)\s+de\s+retard\b/giu
const RENVOI_A_LA_LOI = /(?:banque\s+centrale|\bbce\b|refinancement)/iu
const DIX_POINTS = /\b(?:10|dix)\s+points?\b/iu

/**
 * Le taux des pénalités que la facture a FIGÉ dans ses conditions de paiement (`penalites`, A7a), s'il se lit sans
 * deviner : un seul pourcentage, à deux décimales au plus, qu'aucun mot ne rapporte à un autre taux (« 12 % l'an ») ni à
 * une autre période que l'année (« 1,5 % par mois » ne se lit pas).
 * Sinon, le taux de la loi s'applique, et le motif dit pourquoi : la facture n'a pas figé ses conditions (validée avant
 * A7), elle n'en porte aucun texte, son texte renvoie au taux de la loi (BCE + 10 points), ou il dit autre chose que
 * l'application ne lit pas — l'écran le cite alors, à vérifier.
 */
export function tauxDeLaFacture(mentionsFigees: boolean, texte: string | null): TauxDeLaFacture {
  if (!mentionsFigees) return { origine: 'loi', motif: 'conditions_non_figees' }
  if (texte == null || texte.trim() === '') return { origine: 'loi', motif: 'aucun_texte' }
  const nombres = [...texte.matchAll(POURCENTAGE)].map((m) => m[1].replace(',', '.'))
  const periodes = TAUX_DIT_ANNUEL.test(texte) ? texte.replace(PERIODE_DU_RETARD, ' ') : texte
  if (nombres.length === 1 && !AUTRE_TAUX.test(texte) && !AUTRE_PERIODE.test(periodes) && /^\d{1,3}(?:\.\d{1,2})?$/.test(nombres[0])) {
    const [entiers, decimales = ''] = nombres[0].split('.')
    const centiemes = Number(entiers) * 100 + Number(decimales.padEnd(2, '0'))
    if (centiemes > 0 && centiemes <= 10_000) return { origine: 'facture', centiemes }
  }
  if (nombres.length === 0 && RENVOI_A_LA_LOI.test(texte) && DIX_POINTS.test(texte)) return { origine: 'loi', motif: 'renvoi_a_la_loi' }
  return { origine: 'loi', motif: 'texte_illisible' }
}

// ── Les pénalités de retard et l'indemnité forfaitaire ───────────────────────────────────────────────────────────────
export type RegimeDesPenalites = 'commerce' | 'commande_publique'

export interface PeriodeDesPenalites {
  du: string
  au: string
  jours: number
  /** Le taux annuel appliqué, en centièmes de point. */
  centiemes: number
}

export type Penalites =
  | { etat: 'sans_objet'; raison: string }
  | {
    // Un semestre sans taux de la BCE (an-penalites-bce#1) : l'indemnité, qui ne dépend d'aucun taux, et la part des semestres au
    // taux connu se calculent ; la part sans taux se dit manquante, jamais comptée — aucun total ne se présente comme entier.
    etat: 'taux_manquant'
    semestres: string[]
    raison: string
    regime: RegimeDesPenalites
    /** Le taux de la loi et son motif (un taux figé lisible n'attend aucun semestre) : l'écran le dit, et cite un texte illisible (jourc-22#1). */
    taux: TauxDeLaFacture
    jours: number
    indemniteCentimes: number
    calculees: { periodes: PeriodeDesPenalites[]; penalitesCentimes: number }
    sansTaux: { du: string; au: string; jours: number; semestre: string }[]
  }
  | {
    etat: 'calculees'
    regime: RegimeDesPenalites
    taux: TauxDeLaFacture
    periodes: PeriodeDesPenalites[]
    jours: number
    penalitesCentimes: number
    indemniteCentimes: number
  }

export interface EntreeDesPenalites {
  typeClient: TypeClient | null
  /** Ce que la facture a figé à sa validation (A7a) : la marque, et le texte des pénalités qu'elle imprime. */
  mentionsFigees: boolean
  penalitesFigees: string | null
  dateEcheance: string
  /** Le jour de Paris (`aujourdHuiAParis`) : le dernier jour compté. */
  aujourdHui: string
  /** Le TTC qui reste dû, en centimes. */
  resteCentimes: number
  /** Le taux de la BCE de chaque semestre, en centièmes de point : SANS DÉFAUT — un semestre absent se demande. */
  tauxBce: Readonly<Record<string, number>>
}

export const RAISON_PARTICULIER =
  'Ni pénalités de retard ni indemnité forfaitaire : la facture est adressée à un particulier, que ces règles ne visent '
  + 'pas (C. com., art. L441-10 : entre professionnels).'
const RAISON_ETRANGER =
  'Rien n’est calculé : le client est établi hors de France, et la loi qui régit son retard dépend du contrat.'
const RAISON_TYPE_INCONNU =
  'Rien n’est calculé : la facture ne dit pas si le client est une entreprise, un organisme public ou un particulier.'

/**
 * Les pénalités de retard et l'indemnité forfaitaire d'une facture en retard, au jour de Paris `aujourdHui`. Entre
 * entreprises (`assujetti`), le taux figé lisible, sinon celui de la BCE de chaque semestre majoré de 10 points, chaque
 * jour de retard compté sous le taux de son semestre ; pour un organisme public, le taux de la BCE du semestre où le
 * retard a commencé, majoré de 8 points, pour tout le retard. Le premier jour compté est le lendemain de l'échéance, le
 * dernier `aujourdHui`. Rien pour un particulier, un client établi hors de France ou un type inconnu : la raison le dit.
 */
export function penalitesDeRetard(e: EntreeDesPenalites): Penalites {
  if (e.typeClient === 'non_assujetti') return { etat: 'sans_objet', raison: RAISON_PARTICULIER }
  if (e.typeClient === 'etranger') return { etat: 'sans_objet', raison: RAISON_ETRANGER }
  if (e.typeClient !== 'assujetti' && e.typeClient !== 'organisme_public') return { etat: 'sans_objet', raison: RAISON_TYPE_INCONNU }
  const premier = enJours(e.dateEcheance) + 1
  const dernier = enJours(e.aujourdHui)
  if (dernier < premier) return { etat: 'sans_objet', raison: 'La facture n’est pas en retard : son échéance n’est pas passée.' }
  if (!Number.isSafeInteger(e.resteCentimes) || e.resteCentimes <= 0) {
    return { etat: 'sans_objet', raison: 'Rien ne reste dû sur cette facture.' }
  }

  const regime: RegimeDesPenalites = e.typeClient === 'organisme_public' ? 'commande_publique' : 'commerce'
  const taux: TauxDeLaFacture = regime === 'commerce'
    ? tauxDeLaFacture(e.mentionsFigees, e.penalitesFigees)
    : { origine: 'loi', motif: 'aucun_texte' }
  // Les périodes : une seule pour un organisme public ou un taux figé, une par semestre sous le taux de la loi.
  const bornes: { du: number; au: number; semestre: string }[] = []
  if (regime === 'commande_publique' || taux.origine === 'facture') {
    bornes.push({ du: premier, au: dernier, semestre: semestreDe(enDate(premier)) })
  } else {
    for (let du = premier; du <= dernier;) {
      const au = Math.min(enJours(finDuSemestre(enDate(du))), dernier)
      bornes.push({ du, au, semestre: semestreDe(enDate(du)) })
      du = au + 1
    }
  }
  const manquants = taux.origine === 'facture'
    ? []
    : [...new Set(bornes.map((b) => b.semestre))].filter((s) => !Number.isSafeInteger(e.tauxBce[s]))
  const majoration = regime === 'commerce' ? 1000 : 800
  const enPeriode = (b: { du: number; au: number; semestre: string }): PeriodeDesPenalites => ({
    du: enDate(b.du), au: enDate(b.au), jours: b.au - b.du + 1,
    centiemes: taux.origine === 'facture' ? taux.centiemes : e.tauxBce[b.semestre] + majoration,
  })
  // Σ reste × taux × jours / (365 × 10 000), en entiers longs, arrondie une fois au centime, le demi vers le haut.
  const somme = (periodes: readonly PeriodeDesPenalites[]) => {
    const numerateur = periodes.reduce((s, p) => s + BigInt(e.resteCentimes) * BigInt(p.centiemes) * BigInt(p.jours), 0n)
    const diviseur = 3_650_000n
    return Number((2n * numerateur + diviseur) / (2n * diviseur))
  }
  if (manquants.length > 0) {
    const connues = bornes.filter((b) => !manquants.includes(b.semestre)).map(enPeriode)
    return {
      etat: 'taux_manquant', semestres: manquants,
      raison: `Le taux de la BCE ${manquants.map(enMotsDuSemestre).join(' et ')} n’est pas encore dans l’application : `
        + 'le total des pénalités ne se calcule pas sans lui.',
      regime, taux, jours: dernier - premier + 1, indemniteCentimes: INDEMNITE_FORFAITAIRE_CENTIMES,
      calculees: { periodes: connues, penalitesCentimes: somme(connues) },
      sansTaux: bornes.filter((b) => manquants.includes(b.semestre))
        .map((b) => ({ du: enDate(b.du), au: enDate(b.au), jours: b.au - b.du + 1, semestre: b.semestre })),
    }
  }
  const periodes = bornes.map(enPeriode)
  const penalitesCentimes = somme(periodes)
  return {
    etat: 'calculees', regime, taux, periodes, jours: dernier - premier + 1, penalitesCentimes,
    indemniteCentimes: INDEMNITE_FORFAITAIRE_CENTIMES,
  }
}

// ── Les mots ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export function enMotsDuSemestre(semestre: string): string {
  return `du ${semestre.endsWith('S1') ? '1er' : '2d'} semestre ${semestre.slice(0, 4)}`
}

/** Un taux en centièmes de point, à la française : 1215 → « 12,15 % ». */
export function tauxEnMots(centiemes: number): string {
  return `${Math.trunc(centiemes / 100)},${String(centiemes % 100).padStart(2, '0')} %`
}

/** D'où vient le taux montré, en une phrase. */
export function origineDuTauxEnMots(regime: RegimeDesPenalites, taux: TauxDeLaFacture): string {
  if (regime === 'commande_publique') {
    return 'Intérêts moratoires d’un acheteur public : le taux de la BCE du semestre où le retard a commencé, majoré de '
      + '8 points (C. commande publique, art. R2192-31) ; le taux d’une facture ne le change pas.'
  }
  if (taux.origine === 'facture') return 'Le taux que la facture a figé dans ses conditions de paiement.'
  const loi = 'le taux de la BCE de chaque semestre, majoré de 10 points (C. com., art. L441-10, II)'
  switch (taux.motif) {
    case 'renvoi_a_la_loi': return `La facture renvoie au taux de la loi : ${loi}.`
    case 'aucun_texte': return `La facture ne fixe aucun taux : ${loi}.`
    case 'conditions_non_figees': return `La facture n’a pas figé ses conditions de paiement (validée avant le 29/10/2026) : ${loi}. Ses mentions peuvent stipuler un autre taux : à vérifier.`
    case 'texte_illisible': return `Le texte des pénalités de la facture ne se lit pas sans deviner : ${loi}, à vérifier contre ce texte.`
  }
}
