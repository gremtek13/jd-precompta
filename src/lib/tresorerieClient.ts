import { facturesAEncaisser, motsDuSolde } from './analyseClient'
import type { AchatDuClient } from './achatsClientVue'
import type { PaiementDeclare } from './achatsClient'
import { soldeAuReleve, type SoldeLu } from './banqueClient'
import { banqueParCompte, type ComptesDuClient } from './banqueClientParCompte'
import {
  composerEcheancier, cotisationSansMontantAPayer, dateEnLettres, libelleDeLaCotisation, montantDeLaCotisation, type CotisationDeLEcheancier, type DossierDeLEcheancier, type EcheanceDuClient, type NatureEcheance,
} from './echeancierClient'
import type { ImpotDuDossier } from './echeancesFiscales'
import { ajouterJours } from './format'
import type { LectureComplete } from './lectureComplete'
import type { ListesDesVentes } from './tuilesVentes'
import type { ControleReleveBancaire, LigneBancaire, ReglementGroupe } from './types'

// « MA TRÉSORERIE À 90 JOURS » (ligne 51.5, partie C, étape C8 ; conception : HISTORIQUE.md, « L'ESPACE CLIENT, LOGICIEL DE
// GESTION DU CLIENT : LE PREMIER GROUPE, LA PARITÉ, ET AU-DELÀ », partie C, la proposition C8 et son étape). Voir venir un
// découvert : le solde LU, plus ce que les clients doivent, à l'échéance de chaque facture, moins ce qui est dû à l'État et
// à l'Urssaf (l'échéancier de C1), jour après jour, sur les 90 jours de Paris qui viennent. SANS migration : la page ne lit
// que ce que les cases « Banque » et « Ventes » ouvrent déjà, par les lectures de « Mon analyse » et de « Mon échéancier ».
//
// RIEN N'EST JUGÉ À NOUVEAU : le solde est celui de `soldeAuReleve` (le dernier relevé au solde contrôlé, jamais une somme
// de mouvements), compte par compte avec `banqueParCompte` quand le dossier en tient plusieurs ; le reste dû d'une facture,
// `facturesAEncaisser` (lib/analyseClient.ts) ; les échéances et leurs montants, `composerEcheancier` (lib/echeancierClient.ts).
//
// LES CHOIX (récit : HISTORIQUE.md, « 13/11/2026 — « MA TRÉSORERIE À 90 JOURS » (C8) ») :
// - La page s'ouvre avec la case « Banque » : sans solde, rien ne se projette. « Ventes » ajoute les créances ; sans elle,
//   elles sont « non comptées », et la page le dit.
// - L'horizon : d'aujourd'hui (inclus, au jour de Paris) à aujourd'hui plus 90 jours (exclu) — la convention de l'échéancier.
// - Seule une créance À VENIR dans l'horizon entre dans la projection, à son échéance ; une facture en retard, sans échéance
//   ou échue après l'horizon se dit à part, non comptée : la projection ne promet jamais un encaissement dont la date n'est
//   pas sûre. Le même jour, les sorties passent avant les entrées : le point le plus bas n'est jamais flatté.
// - Une échéance sans montant connu (impôts, TVA) se nomme, non comptée : jamais 0.
// - « Prévision » : un montant que personne n'a encore appelé — l'échéance prévisionnelle d'une caisse, l'impôt calculé sur
//   un barème à confirmer (`MontantDEcheance.estimation`). Le prévisionnel du CABINET (le plan de trésorerie de l'onglet
//   Financement) ne se lit pas : il se calcule des écritures, que le client ne lit jamais ; le montrer demanderait une
//   publication (comme les situations de C4), donc une migration — la question C8-Q2.
// - Les achats (ce que tu dois à tes fournisseurs) : comptés derrière `ACHATS_DU_CLIENT_PREVUS` (B4) et avec la case
//   « Achats », relue à la base ; drapeau baissé ou case fermée, « non comptés », dits comme avant. Une facture d'achat À
//   VENIR dans l'horizon sort à son échéance, pour son reste dû ; en retard, sans échéance ou échue après l'horizon, elle se
//   dit à part avec sa somme ; une facture sans montant lu, un avoir, jamais comptés ni mis à 0. Ce qui la règle : un
//   mouvement du relevé ou une part de règlement groupé qui la cite, ou ce que le client a DÉCLARÉ payé (B4) — le plus fort
//   des deux, jamais leur somme, qui compterait deux fois le même paiement. Payé au jour du solde ou avant, il est dans le
//   solde ; après, il est dit, avec sa somme (`reglementDeLAchat`).
// - Une source lue en partie rend la projection MUETTE, avec son motif : un solde à 90 jours sans une partie de ses sorties
//   serait trop beau, sans une partie de ses entrées trop sombre, et l'un comme l'autre se lirait comme un chiffre.
//
// Tout montant en centimes entiers. Module PUR : la lecture est dans lib/tresorerieClientLecture.ts. Les mots tutoient et ne
// nomment aucun onglet (`MOTS_DU_CABINET`, confronté par le test). Rien ne s'écrit depuis cette page.

// ── Le drapeau, et qui voit la page ───────────────────────────────────────────────────────────────────────────────────
// Réexporté de lib/tresorerieClientDrapeau.ts, une feuille que le démarrage lit sans tirer ce module (coqueSansModuleLourd.test.ts).
export { TRESORERIE_A_90_JOURS_OFFERTE, maTresorerieOuverte } from './tresorerieClientDrapeau'

// ── L'horizon ──────────────────────────────────────────────────────────────────────────────────────────────────────────
export const HORIZON_EN_JOURS = 90

/** Le premier jour HORS de l'horizon : aujourd'hui plus 90 jours (exclu). */
export function finDeLHorizon(aujourdHui: string): string {
  return ajouterJours(aujourdHui, HORIZON_EN_JOURS)
}

/** Le dernier jour de l'horizon, tel que la page le dit (« jusqu'au … »). */
export function dernierJourDeLHorizon(aujourdHui: string): string {
  return ajouterJours(aujourdHui, HORIZON_EN_JOURS - 1)
}

// ── Le départ : le solde lu ────────────────────────────────────────────────────────────────────────────────────────────
export type ControleDeLaTresorerie = Pick<ControleReleveBancaire, 'id' | 'solde_final' | 'coherent' | 'periode_fin' | 'created_at'>
  & { compte_bancaire_id?: string | null }

/** Un compte clos que la projection laisse de côté : son nom (que le client lit) et le jour de sa clôture. */
export interface CompteClos { libelle: string; closLe: string }

/**
 * Les soldes lus, un par compte : un seul tant que le dossier ne tient qu'un compte (ou que `COMPTES_BANCAIRES_PREVUS` est
 * baissé, `comptes` à `sans_objet`) ; un par compte sinon. Les comptes retenus par `banqueParCompte` (un relevé d'un compte
 * que la lecture n'a pas rendu) : muet, avec sa raison.
 *
 * UN COMPTE CLOS AU PLUS TARD AUJOURD'HUI N'ENTRE PAS DANS LA PROJECTION (relecture adverse du 27/11/2026) : il ne tient plus
 * d'argent et ne recevra rien. Compté, il la faussait des deux côtés — sans relevé contrôlé, il la rendait muette (« un de
 * tes comptes n'a pas de solde contrôlé ») ; avec un, son dernier solde, souvent ancien, s'ajoutait et reculait le départ à
 * sa date, taisant tout ce qui a bougé depuis sur les autres. Il se dit à part (`clos`). Tous clos, rien ne s'écarte : la
 * projection d'hier, plutôt qu'aucun départ. Une clôture à venir ne compte pas : le compte tient encore son solde.
 */
export function soldesDeLaBanque(
  comptes: ComptesDuClient, controles: LectureComplete<ControleDeLaTresorerie>, aujourdHui: string,
): { etat: 'retenus'; raison: string } | { etat: 'lus'; soldes: SoldeLu[]; clos: CompteClos[] } {
  // Les mouvements ne servent qu'aux mois manquants, que la trésorerie ne dit pas : une liste vide et entière.
  const banque = banqueParCompte(comptes, { lignes: [], complete: true, motif: null }, controles)
  if (banque.etat === 'retenue') return { etat: 'retenus', raison: banque.raison }
  if (banque.etat === 'un') return { etat: 'lus', soldes: [soldeAuReleve(controles)], clos: [] }
  const estClos = (c: (typeof banque.comptes)[number]) => c.compte.clos_le !== null && c.compte.clos_le <= aujourdHui
  const ouverts = banque.comptes.filter((c) => !estClos(c))
  if (ouverts.length === 0) return { etat: 'lus', soldes: banque.comptes.map((c) => c.solde), clos: [] }
  return {
    etat: 'lus',
    soldes: ouverts.map((c) => c.solde),
    clos: banque.comptes.filter(estClos).map((c) => ({ libelle: c.compte.libelle, closLe: c.compte.clos_le! })),
  }
}

/** Ce que l'écran dit d'un compte clos laissé hors de la projection. */
export function phraseDuCompteClos(c: CompteClos): string {
  return `Ton compte « ${c.libelle} », clos le ${enLettres(c.closLe)}, n’entre pas dans la projection : un compte clos ne tient plus d’argent.`
}

export type Depart =
  | { etat: 'muet'; motif: string }
  | { etat: 'sans_solde'; phrase: string }
  | {
    etat: 'lu'
    centimes: number
    /** La date du solde le plus ANCIEN : ce qui a bougé depuis n'est pas compté. */
    au: string
    comptes: number
    /** Vrai quand les comptes n'ont pas leur dernier relevé à la même date. */
    datesDifferentes: boolean
  }

/** Le départ de la projection : la somme des soldes lus, en centimes, ou ce qui l'empêche. */
export function departDesSoldes(soldes: readonly SoldeLu[]): Depart {
  if (soldes.length === 0) return { etat: 'muet', motif: 'aucun compte bancaire n’a été rendu' }
  const muet = soldes.find((s): s is Extract<SoldeLu, { etat: 'muet' }> => s.etat === 'muet')
  if (muet) return { etat: 'muet', motif: muet.motif }
  const manquant = soldes.find((s) => s.etat !== 'lu')
  if (manquant) {
    return {
      etat: 'sans_solde',
      phrase: soldes.length === 1 ? motsDuSolde(manquant) : `Un de tes comptes bancaires n’a pas de solde contrôlé : ${motsDuSolde(manquant).replace(/^Pas de solde à afficher : /, '')}`,
    }
  }
  const lus = soldes as readonly Extract<SoldeLu, { etat: 'lu' }>[]
  const dates = lus.map((s) => s.au).sort()
  return {
    etat: 'lu',
    centimes: lus.reduce((t, s) => t + Math.round(s.solde * 100), 0),
    au: dates[0],
    comptes: lus.length,
    datesDifferentes: dates[0] !== dates[dates.length - 1],
  }
}

// ── Les sources ────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Les ventes : `fermees` sans la case « Ventes » (non comptées, dit) ; les listes telles que la lecture les rend sinon. */
export type CreancesDeLaTresorerie =
  | { etat: 'fermees' }
  | { etat: 'illisibles'; motif: string }
  | { etat: 'lues'; listes: Pick<ListesDesVentes, 'factures' | 'facturesIncompletes' | 'lignes' | 'encaissements' | 'parts' | 'encaissementsIncomplets'> }

/** Les échéances de l'échéancier (C1), composées AVEC leurs montants ; `partiel` dit une lecture incomplète. */
export type EcheancesDeLaTresorerie =
  | { etat: 'illisibles'; motif: string }
  | {
    etat: 'lues'
    echeances: readonly EcheanceDuClient[]
    /** Les échéances de cotisation lues, avec leur montant versé : ce qui dit si l'une est peut-être déjà payée. */
    cotisations: readonly CotisationDeLEcheancier[]
    partiel: string | null
  }

/** Ce que la trésorerie lit d'un mouvement du relevé : sa date, son montant, et l'échéance de cotisation qu'il paie. */
export type MouvementDuReleve = Pick<LigneBancaire, 'id' | 'date' | 'montant' | 'cotisation_id'>
  /** La pièce qu'il règle : lue seulement quand les achats se comptent (`ACHATS_DU_CLIENT_PREVUS`, lib/tresorerieClientLecture.ts). */
  & { piece_id?: string | null }
export const COLONNES_DU_RELEVE = 'id, date, montant, cotisation_id'

/** La lecture de l'échéancier (lib/echeancierClientLecture.ts, `LectureEcheancier`), redite ici : un module de calcul ne
 *  dépend d'aucun module qui lit. */
export type EcheancierLu =
  | { etat: 'lu' | 'partiel'; dossier: DossierDeLEcheancier | null; cotisations: readonly CotisationDeLEcheancier[]; motif: string | null }
  | { etat: 'illisible'; motif: string }

/**
 * Les échéances de C1, composées AVEC leurs montants (la page ne s'ouvre qu'avec « Banque ») ; lues en partie, `partiel`
 * porte le motif. `impot` : obligatoire, comme pour l'échéancier (`SANS_IMPOT_SUR_LES_SOCIETES` tant que LIA4 n'est pas là).
 */
export function echeancesDeLEcheancier(lecture: EcheancierLu, aujourdHui: string, impot: ImpotDuDossier): EcheancesDeLaTresorerie {
  if (lecture.etat === 'illisible') return { etat: 'illisibles', motif: lecture.motif }
  const echeancier = composerEcheancier({ aujourdHui, dossier: lecture.dossier, cotisations: lecture.cotisations, avecMontants: true, impot })
  return {
    etat: 'lues', echeances: echeancier.echeances, cotisations: lecture.cotisations,
    partiel: lecture.etat === 'partiel' ? (lecture.motif ?? 'ton échéancier n’a été lu qu’en partie') : null,
  }
}

/** Ce que la trésorerie lit d'une facture d'achat : de quoi la dire, la dater et la chiffrer. */
export type PieceDAchatLue = Pick<AchatDuClient, 'id' | 'tiers' | 'montant_ttc' | 'date_echeance' | 'identite_numero'>
  & { identite_nature: 'facture' | 'avoir' | null }
export const COLONNES_DES_ACHATS_DE_LA_TRESORERIE = 'id, dossier_id, tiers, montant_ttc, date_echeance, identite_numero, identite_nature'
/** Ce qu'elle lit d'un paiement déclaré (B4) et d'une part de règlement groupé. */
export type DeclarationDePaiement = Pick<PaiementDeclare, 'piece_id' | 'date_paiement' | 'montant' | 'retire_le'>
export const COLONNES_DES_DECLARATIONS = 'id, dossier_id, piece_id, date_paiement, montant, retire_le'
export type PartDeReglement = Pick<ReglementGroupe, 'ligne_bancaire_id' | 'piece_id' | 'montant'>
export const COLONNES_DES_PARTS = 'id, dossier_id, ligne_bancaire_id, piece_id, montant'

/**
 * Les achats du client : `fermes` quand le drapeau de leur migration est baissé (non suivis ici, dit) ; `hors_de_l_acces`
 * quand la case « Achats » ne l'est pas en base (son accès ne les ouvre pas, dit — « pas encore suivies » laissait croire que
 * le cabinet ne les suivait pas, 25/12/2026) ; les listes telles que la lecture les rend sinon, chacune dite entière ou non.
 */
export type AchatsDeLaTresorerie =
  | { etat: 'fermes' }
  | { etat: 'hors_de_l_acces' }
  | { etat: 'illisibles'; motif: string }
  | {
    etat: 'lus'
    pieces: LectureComplete<PieceDAchatLue>
    declarations: LectureComplete<DeclarationDePaiement>
    parts: LectureComplete<PartDeReglement>
  }

// ── La projection ──────────────────────────────────────────────────────────────────────────────────────────────────────
export type NatureDuMouvement = 'creance' | 'achat' | NatureEcheance

export interface MouvementPrevu {
  id: string
  date: string
  nature: NatureDuMouvement
  libelle: string
  /** Signé : positif, ce qui entre ; négatif, ce qui sort. */
  centimes: number
  /** Un montant que personne n'a encore appelé (une estimation). */
  prevision: boolean
  /** Le solde après ce mouvement. */
  soldeApresCentimes: number
}

/** Ce que la projection ne compte pas, et pourquoi : chaque ligne se dit. */
export interface NonCompte {
  cle: string
  phrase: string
  /** La somme en jeu quand elle est connue ; nulle sinon (jamais 0 pour « inconnue »). */
  centimes: number | null
}

export type Tresorerie =
  | { etat: 'sans_depart'; depart: Exclude<Depart, { etat: 'lu' }> }
  | { etat: 'muette'; depart: Extract<Depart, { etat: 'lu' }>; motif: string }
  | {
    etat: 'projetee'
    depart: Extract<Depart, { etat: 'lu' }>
    mouvements: MouvementPrevu[]
    entreesCentimes: number
    sortiesCentimes: number
    /** Le solde au dernier jour de l'horizon. */
    finCentimes: number
    /** Le point le plus bas, départ compris, et sa date (la date du solde lu quand c'est le départ). */
    pointBas: { centimes: number; date: string }
    /** Le premier jour où le solde passe sous zéro, ou nul. */
    premierDecouvert: string | null
    avecPrevision: boolean
    nonComptes: NonCompte[]
  }

const RANG_DE_LA_NATURE: Record<NatureEcheance, number> = { impots: 0, tva: 1, cotisations: 2 }

function libelleDeLaFacture(numero: string | null): string {
  return numero ? `Facture ${numero} : ce que ton client te doit encore` : 'Une facture : ce que ton client te doit encore'
}

/** Ce que la trésorerie sait du paiement d'une échéance de cotisation. */
export type ReglementDeLaCotisation =
  | { etat: 'a_payer' }
  /** Payée par un mouvement du relevé daté du jour du solde ou avant : elle est DANS le solde lu. */
  | { etat: 'dans_le_solde'; le: string }
  /** Payée par un mouvement daté après le solde : ni dans le solde, ni à payer encore. */
  | { etat: 'apres_le_solde'; le: string; centimes: number }
  /** Un montant versé est saisi, sans mouvement du relevé qui la paie : peut-être déjà payée, on ne sait pas quand. */
  | { etat: 'peut_etre_payee'; centimes: number | null }

/**
 * Une échéance de cotisation est-elle déjà payée ? Par un mouvement du relevé qui la cite (`lignes_bancaires.cotisation_id`,
 * posé par `rapprocher_cotisation`, que le client « Banque » lit), daté au jour du solde ou avant (dans le solde) ou après ;
 * sinon, un montant versé saisi sans mouvement la dit « peut-être déjà payée », jamais comptée en silence. Une échéance
 * payée depuis le compte personnel ne vient jamais jusqu'ici : l'échéancier l'écarte déjà.
 */
export function reglementDeLaCotisation(
  cotisation: CotisationDeLEcheancier, releve: readonly MouvementDuReleve[], au: string,
): ReglementDeLaCotisation {
  const mouvement = releve.find((m) => m.cotisation_id === cotisation.id)
  if (mouvement) {
    return mouvement.date <= au
      ? { etat: 'dans_le_solde', le: mouvement.date }
      : { etat: 'apres_le_solde', le: mouvement.date, centimes: Math.abs(Math.round(mouvement.montant * 100)) }
  }
  if (cotisation.montant_verse != null) {
    const montant = cotisation.montant_verse
    return { etat: 'peut_etre_payee', centimes: Number.isFinite(montant) ? Math.round(montant * 100) : null }
  }
  return { etat: 'a_payer' }
}

function libelleDeLAchat(piece: PieceDAchatLue): string {
  const facture = piece.identite_numero ? `Facture ${piece.identite_numero}` : 'Une facture d’achat'
  return `${facture}${piece.tiers ? ` de ${piece.tiers}` : ''} : ce que tu dois encore`
}

/** Ce qui règle une facture d'achat : la somme réglée, en centimes, et sa part datée après le solde lu. */
export interface ReglementDeLAchat {
  payeCentimes: number
  /** La part de `payeCentimes` datée APRÈS le solde : ni dans le solde, ni à payer encore. */
  apresLeSoldeCentimes: number
}

/**
 * Ce qui règle une facture d'achat. Deux sources, jamais additionnées : le RELEVÉ (un mouvement dont `piece_id` la cite, ou
 * une part de règlement groupé : le montant de la sortie, en centimes, daté du mouvement), et ce que le client a DÉCLARÉ payé
 * (une proposition, B4 ; une déclaration retirée ne compte pas). Le même paiement peut figurer dans les deux — la déclaration
 * puis le rapprochement du cabinet — et les additionner le compterait deux fois : on retient la plus forte, le relevé à
 * égalité (il est vérifié). Un remboursement ne rend jamais une somme négative. Une part dont le mouvement n'est pas dans le
 * relevé lu est datée après le solde : le moins sûr, dit.
 */
export function reglementDeLAchat(
  pieceId: string, releve: readonly MouvementDuReleve[], parts: readonly PartDeReglement[],
  declarations: readonly DeclarationDePaiement[], au: string,
): ReglementDeLAchat {
  const dateDuMouvement = new Map(releve.map((m) => [m.id, m.date]))
  const parLeReleve = { total: 0, apres: 0 }
  const sortie = (montant: number, date: string | undefined) => {
    const centimes = -Math.round(montant * 100)
    parLeReleve.total += centimes
    if (date === undefined || date > au) parLeReleve.apres += centimes
  }
  for (const m of releve) if (m.piece_id === pieceId) sortie(m.montant, m.date)
  for (const p of parts) if (p.piece_id === pieceId) sortie(p.montant, dateDuMouvement.get(p.ligne_bancaire_id))
  const declare = { total: 0, apres: 0 }
  for (const d of declarations) {
    if (d.piece_id !== pieceId || d.retire_le !== null) continue
    const centimes = Math.round(d.montant * 100)
    declare.total += centimes
    if (d.date_paiement > au) declare.apres += centimes
  }
  const retenu = declare.total > parLeReleve.total ? declare : parLeReleve
  return { payeCentimes: Math.max(0, retenu.total), apresLeSoldeCentimes: Math.max(0, Math.min(retenu.apres, retenu.total)) }
}

/**
 * Les factures d'achat lues en entier : celles à venir dans l'horizon entrent dans `prevus`, à leur échéance et pour leur
 * reste dû ; le reste se dit dans `nonComptes`, jamais compté ni mis à 0. Écrit dans les deux listes que l'appelant tient.
 */
function composerLesAchats(entree: {
  aujourdHui: string
  fin: string
  au: string
  /** `depart.datesDifferentes` : un paiement d'après `au` est peut-être déjà dans le solde d'un compte au relevé plus récent. */
  datesDifferentes: boolean
  achats: Extract<AchatsDeLaTresorerie, { etat: 'lus' }>
  releve: readonly MouvementDuReleve[]
  prevus: Omit<MouvementPrevu, 'soldeApresCentimes'>[]
  nonComptes: NonCompte[]
}): void {
  const { aujourdHui, fin, au, datesDifferentes, achats, releve, prevus, nonComptes } = entree
  const enRetard = { nombre: 0, centimes: 0 }
  const sansEcheance = { nombre: 0, centimes: 0 }
  const apresLHorizon = { nombre: 0, centimes: 0 }
  let sansMontant = 0
  let avoirs = 0
  let payeDepuisLeReleve = 0
  for (const piece of achats.pieces.lignes) {
    if (piece.identite_nature === 'avoir' || (piece.montant_ttc != null && piece.montant_ttc < 0)) { avoirs += 1; continue }
    if (piece.montant_ttc == null || !Number.isFinite(piece.montant_ttc)) { sansMontant += 1; continue }
    const reglement = reglementDeLAchat(piece.id, releve, achats.parts.lignes, achats.declarations.lignes, au)
    const total = Math.round(piece.montant_ttc * 100)
    payeDepuisLeReleve += Math.min(reglement.apresLeSoldeCentimes, total)
    const reste = total - reglement.payeCentimes
    if (reste <= 0) continue
    if (piece.date_echeance == null) { sansEcheance.nombre += 1; sansEcheance.centimes += reste; continue }
    if (piece.date_echeance < aujourdHui) { enRetard.nombre += 1; enRetard.centimes += reste; continue }
    if (piece.date_echeance >= fin) { apresLHorizon.nombre += 1; apresLHorizon.centimes += reste; continue }
    prevus.push({
      id: `achat-${piece.id}`, date: piece.date_echeance, nature: 'achat', libelle: libelleDeLAchat(piece),
      centimes: -reste, prevision: false,
    })
  }
  if (enRetard.nombre > 0) nonComptes.push({ cle: 'achats-en-retard', phrase: nonCompteAchatsEnRetard(enRetard.nombre), centimes: enRetard.centimes })
  if (sansEcheance.nombre > 0) nonComptes.push({ cle: 'achats-sans-echeance', phrase: nonCompteAchatsSansEcheance(sansEcheance.nombre), centimes: sansEcheance.centimes })
  if (apresLHorizon.nombre > 0) nonComptes.push({ cle: 'achats-apres', phrase: nonCompteAchatsApres(apresLHorizon.nombre), centimes: apresLHorizon.centimes })
  if (sansMontant > 0) nonComptes.push({ cle: 'achats-sans-montant', phrase: nonCompteAchatsSansMontant(sansMontant), centimes: null })
  if (avoirs > 0) nonComptes.push({ cle: 'achats-avoirs', phrase: nonCompteAvoirsDAchat(avoirs), centimes: null })
  if (payeDepuisLeReleve > 0) {
    nonComptes.push({ cle: 'achats-payes-depuis-le-releve', phrase: nonCompteAchatsPayesDepuisLeReleve(au, datesDifferentes), centimes: payeDepuisLeReleve })
  }
}

/**
 * La trésorerie des 90 jours qui suivent `aujourdHui` (jour de Paris, AAAA-MM-JJ). Sans solde lu, rien ne se projette ; une
 * source lue en partie rend la projection muette ; ce qui n'est pas compté se dit, ligne par ligne.
 */
export function composerTresorerie(entree: {
  aujourdHui: string
  depart: Depart
  creances: CreancesDeLaTresorerie
  echeances: EcheancesDeLaTresorerie
  /** Les achats du client : OBLIGATOIRE, sans défaut — `fermes` dit « non comptés », comme avant. */
  achats: AchatsDeLaTresorerie
  /** Le relevé du dossier, EN ENTIER : il dit quelle échéance un mouvement a déjà payée, et quand. */
  releve: LectureComplete<MouvementDuReleve>
}): Tresorerie {
  const { aujourdHui, depart, creances, echeances, achats, releve } = entree
  if (depart.etat !== 'lu') return { etat: 'sans_depart', depart }
  const motifs = [
    creances.etat === 'illisibles' ? `tes ventes : ${creances.motif}` : null,
    creances.etat === 'lues' && (creances.listes.facturesIncompletes ?? creances.listes.encaissementsIncomplets) != null
      ? `tes ventes : ${creances.listes.facturesIncompletes ?? creances.listes.encaissementsIncomplets}` : null,
    echeances.etat === 'illisibles' ? `tes échéances : ${echeances.motif}` : null,
    echeances.etat === 'lues' && echeances.partiel != null ? `tes échéances : ${echeances.partiel}` : null,
    achats.etat === 'illisibles' ? `tes achats : ${achats.motif}` : null,
    ...(achats.etat === 'lus'
      ? [achats.pieces, achats.declarations, achats.parts].map((l) => (l.complete ? null : `tes achats : ${l.motif ?? 'lus en partie'}`))
      : []),
    releve.complete ? null : `ton relevé : ${releve.motif ?? 'lu en partie'}`,
  ].filter((m): m is string => m !== null)
  if (motifs.length > 0) {
    return { etat: 'muette', depart, motif: motifs.join(' ; ') }
  }

  const fin = finDeLHorizon(aujourdHui)
  const dansLHorizon = (date: string) => date >= aujourdHui && date < fin
  const prevus: Omit<MouvementPrevu, 'soldeApresCentimes'>[] = []
  const nonComptes: NonCompte[] = []

  // Les créances.
  if (creances.etat === 'fermees') {
    nonComptes.push({ cle: 'ventes-fermees', phrase: NON_COMPTE_VENTES_FERMEES, centimes: null })
  } else if (creances.etat === 'lues') {
    const enRetard = { nombre: 0, centimes: 0 }
    const sansEcheance = { nombre: 0, centimes: 0 }
    const apres = { nombre: 0, centimes: 0 }
    for (const { facture: f, resteCentimes } of facturesAEncaisser(creances.listes)) {
      if (f.date_echeance == null) { sansEcheance.nombre += 1; sansEcheance.centimes += resteCentimes; continue }
      if (f.date_echeance < aujourdHui) { enRetard.nombre += 1; enRetard.centimes += resteCentimes; continue }
      if (f.date_echeance >= fin) { apres.nombre += 1; apres.centimes += resteCentimes; continue }
      prevus.push({
        id: `facture-${f.id}`, date: f.date_echeance, nature: 'creance', libelle: libelleDeLaFacture(f.numero),
        centimes: resteCentimes, prevision: false,
      })
    }
    if (enRetard.nombre > 0) nonComptes.push({ cle: 'creances-en-retard', phrase: nonCompteEnRetard(enRetard.nombre), centimes: enRetard.centimes })
    if (sansEcheance.nombre > 0) nonComptes.push({ cle: 'creances-sans-echeance', phrase: nonCompteSansEcheance(sansEcheance.nombre), centimes: sansEcheance.centimes })
    if (apres.nombre > 0) nonComptes.push({ cle: 'creances-apres', phrase: nonCompteApres(apres.nombre), centimes: apres.centimes })
    // Encaissé APRÈS la date du solde (le jour du mouvement qui le porte, sinon celui de l'encaissement) : ce n'est plus un
    // reste dû, et ce n'est pas encore dans le solde lu — ni compté deux fois, ni perdu en silence : dit, avec sa somme.
    // Les espèces vont à la caisse, jamais au solde bancaire : hors de ce compte.
    const dateDuMouvement = new Map(releve.lignes.map((m) => [m.id, m.date]))
    const facturesDuDossier = new Set(creances.listes.factures.filter((f) => f.type === 'facture').map((f) => f.id))
    let depuisLeReleve = 0
    for (const e of creances.listes.encaissements) {
      if (e.retire_le != null || e.moyen === 'especes' || !facturesDuDossier.has(e.facture_id)) continue
      const jour = (e.ligne_bancaire_id != null ? dateDuMouvement.get(e.ligne_bancaire_id) : undefined) ?? e.date_encaissement
      if (jour > depart.au && jour <= aujourdHui) depuisLeReleve += Math.round(e.montant * 100)
    }
    if (depuisLeReleve !== 0) {
      nonComptes.push({ cle: 'encaisse-depuis-le-releve', phrase: nonCompteEncaisseDepuisLeReleve(depart.au, depart.datesDifferentes), centimes: depuisLeReleve })
    }
    // REL-BQ2 (A) : un chèque se date du jour où il est remis ou reçu, jamais de son crédit au compte (BOI-TVA-BASE-20-20,
    // § 40). Encaissé au plus tard à la date du solde, mais qu'aucun mouvement du relevé ne porte encore, il n'est plus un
    // reste dû et il n'est pas dans le solde lu : sans cette ligne, il disparaissait de la projection sans un mot. Dit à
    // part, avec sa somme, jamais ajouté au solde. Un chèque dont le mouvement est du relevé suit la règle d'au-dessus.
    let chequesHorsDuReleve = 0
    for (const e of creances.listes.encaissements) {
      if (e.retire_le != null || e.moyen !== 'cheque' || e.ligne_bancaire_id != null || !facturesDuDossier.has(e.facture_id)) continue
      if (e.date_encaissement <= depart.au) chequesHorsDuReleve += Math.round(e.montant * 100)
    }
    if (chequesHorsDuReleve > 0) {
      nonComptes.push({ cle: 'encaisse-pas-encore-au-releve', phrase: NON_COMPTE_ENCAISSE_PAS_ENCORE_AU_RELEVE, centimes: chequesHorsDuReleve })
    }
  }

  // Les échéances de l'échéancier : comptées avec un montant, nommées sans. Une échéance de cotisation déjà payée ne se
  // compte pas deux fois (voir `reglementDeLaCotisation`).
  if (echeances.etat === 'lues') {
    const cotisations = new Map(echeances.cotisations.map((c) => [`cotisation-${c.id}`, c]))
    for (const e of echeances.echeances) {
      if (!dansLHorizon(e.date) && !(e.auMois && e.date < aujourdHui)) continue
      const cotisation = e.nature === 'cotisations' ? cotisations.get(e.id) : undefined
      const reglement = cotisation ? reglementDeLaCotisation(cotisation, releve.lignes, depart.au) : { etat: 'a_payer' as const }
      if (reglement.etat === 'dans_le_solde') continue
      // Une échéance dont le montant compté est 0 € — appelée à 0 € sans versé, ou un versé saisi à 0 € (couverte par un
      // crédit), sans mouvement du relevé qui la cite : rien à payer, elle ne se dit pas (MONECH-Q1 (A), MONECH-Q2 (A)).
      // Un mouvement qui la paie garde la priorité : il dit ce que le relevé a vraiment vu.
      if (reglement.etat !== 'apres_le_solde' && cotisation && cotisationSansMontantAPayer(cotisation)) continue
      if (reglement.etat !== 'a_payer') {
        nonComptes.push({
          cle: `echeance-${e.id}`,
          phrase: reglement.etat === 'apres_le_solde'
            ? `${e.libelle} (${dateEnLettres(e)}) : ${nonComptePrelevee(reglement.le, depart.datesDifferentes)}`
            : `${e.libelle} (${dateEnLettres(e)}) : ${NON_COMPTE_PEUT_ETRE_PAYEE}`,
          centimes: reglement.centimes,
        })
        continue
      }
      if (e.montant && Number.isFinite(e.montant.valeur) && dansLHorizon(e.date)) {
        prevus.push({
          id: e.id, date: e.date, nature: e.nature, libelle: e.libelle,
          centimes: -Math.round(e.montant.valeur * 100), prevision: e.montant.estimation,
        })
      } else {
        nonComptes.push({ cle: `echeance-${e.id}`, phrase: `${e.libelle} (${dateEnLettres(e)}) : ${NON_COMPTE_SANS_MONTANT}`, centimes: null })
      }
    }
  }

  // LES ÉCHÉANCES DE COTISATION ÉCHUES DEPUIS LE DERNIER RELEVÉ CONTRÔLÉ (relecture adverse du 01/01/2027, previsions#1) :
  // l'échéancier ne rend que celles à venir, et le prélèvement de l'Urssaf du 5, après un relevé du 31, disparaissait sans sa
  // somme — ni dans le solde lu, ni compté, ni dit. La règle d'au-dessus s'y applique (le double compte, C8) : prélevée après
  // le solde, dite avec sa somme ; un versement noté, « peut-être déjà payée » ; rien vu, dite échue avec son montant. Jamais
  // comptée : sa date de paiement n'est pas sûre. Une échéance payée depuis le compte personnel reste hors de ce compte.
  if (echeances.etat === 'lues') {
    const echues = echeances.cotisations
      .filter((c) => c.echeance > depart.au && c.echeance < aujourdHui && c.paiement_personnel_le === null)
      .slice()
      .sort((a, b) => a.echeance.localeCompare(b.echeance) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    for (const c of echues) {
      const reglement = reglementDeLaCotisation(c, releve.lignes, depart.au)
      if (reglement.etat === 'dans_le_solde') continue
      if (reglement.etat !== 'apres_le_solde' && cotisationSansMontantAPayer(c)) continue
      const entete = `${libelleDeLaCotisation(c)} (${dateEnLettres({ date: c.echeance, auMois: false })})`
      const montant = montantDeLaCotisation(c)
      const lu = montant && Number.isFinite(montant.valeur) ? montant.valeur : null
      // Négative, l'échéance est un remboursement attendu (MONECH-Q1) : dit comme tel, sa somme en positif (jourc-19#3).
      const remboursement = lu !== null && lu < 0
      nonComptes.push({
        cle: `echeance-echue-cotisation-${c.id}`,
        phrase: reglement.etat === 'apres_le_solde'
          ? `${entete} : ${nonComptePrelevee(reglement.le, depart.datesDifferentes)}`
          : reglement.etat === 'peut_etre_payee'
            ? `${entete} : ${NON_COMPTE_PEUT_ETRE_PAYEE}`
            : `${entete} : ${(remboursement ? nonCompteRemboursementEchu : nonCompteEchueSansPrelevement)(depart.datesDifferentes)}`,
        centimes: reglement.etat === 'a_payer'
          ? (lu === null ? null : Math.abs(Math.round(lu * 100)))
          : reglement.centimes,
      })
    }
  }

  // Les achats : comptés quand la lecture les rend en entier (voir l'en-tête), « non comptés » sinon. Le prévisionnel du
  // cabinet n'est jamais lu ici.
  if (achats.etat === 'lus') {
    composerLesAchats({ aujourdHui, fin, au: depart.au, datesDifferentes: depart.datesDifferentes, achats, releve: releve.lignes, prevus, nonComptes })
  } else {
    nonComptes.push({ cle: 'achats', phrase: achats.etat === 'hors_de_l_acces' ? NON_COMPTE_ACHATS_HORS_DE_L_ACCES : NON_COMPTE_ACHATS, centimes: null })
  }
  // AUCUNE ÉCHÉANCE DE COTISATION ENREGISTRÉE DANS L'HORIZON (relecture adverse du 01/01/2027, an-ma-banque-annee#1) : en janvier,
  // l'échéancier de la nouvelle année n'est souvent pas encore saisi (les avis arrivent en décembre ou en janvier), et la page
  // disait « ce qui devrait sortir : 0,00 € » sans un mot. Dit, sans montant, jamais compté. Une échéance de l'horizon payée
  // depuis le compte personnel est bien enregistrée : elle fait taire la ligne.
  if (echeances.etat === 'lues' && !echeances.cotisations.some((c) => dansLHorizon(c.echeance))) {
    nonComptes.push({ cle: 'cotisations-non-enregistrees', phrase: NON_COMPTE_COTISATIONS_NON_ENREGISTREES, centimes: null })
  }
  nonComptes.push({ cle: 'previsionnel-du-cabinet', phrase: NON_COMPTE_PREVISIONNEL_DU_CABINET, centimes: null })
  // Ce que rien ne permet de voir : un paiement que l'application ignore encore. Le deviner par montant et date est interdit ;
  // le dire, toujours, est la seule garde.
  nonComptes.push({ cle: 'pas-encore-enregistre', phrase: NON_COMPTE_PAS_ENCORE_ENREGISTRE, centimes: null })
  // Ce qui a bougé entre le dernier relevé et aujourd'hui.
  if (depart.au < ajouterJours(aujourdHui, -1)) {
    nonComptes.push({ cle: 'depuis-le-releve', phrase: nonCompteDepuisLeReleve(depart.au), centimes: null })
  }

  // Le même jour : les sorties d'abord (le point bas jamais flatté), puis la nature, puis l'identifiant — un ordre TOTAL.
  const rang = (m: Omit<MouvementPrevu, 'soldeApresCentimes'>) => (m.nature === 'creance' ? 4 : m.nature === 'achat' ? 3 : RANG_DE_LA_NATURE[m.nature])
  prevus.sort((a, b) => a.date.localeCompare(b.date) || Number(a.centimes >= 0) - Number(b.centimes >= 0) || rang(a) - rang(b)
    || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))

  let solde = depart.centimes
  let pointBas = { centimes: solde, date: depart.au }
  let premierDecouvert: string | null = solde < 0 ? aujourdHui : null
  const mouvements = prevus.map((m) => {
    solde += m.centimes
    if (solde < pointBas.centimes) pointBas = { centimes: solde, date: m.date }
    if (solde < 0 && premierDecouvert === null) premierDecouvert = m.date
    return { ...m, soldeApresCentimes: solde }
  })
  return {
    etat: 'projetee', depart, mouvements,
    entreesCentimes: mouvements.filter((m) => m.centimes > 0).reduce((t, m) => t + m.centimes, 0),
    sortiesCentimes: mouvements.filter((m) => m.centimes < 0).reduce((t, m) => t - m.centimes, 0),
    finCentimes: solde, pointBas, premierDecouvert,
    avecPrevision: mouvements.some((m) => m.prevision),
    nonComptes,
  }
}

// ── Les mots ───────────────────────────────────────────────────────────────────────────────────────────────────────────
// Écrits ici pour que le test les passe tous à `motsDuCabinet`. L'introduction s'affiche avant la lecture : elle n'affirme
// donc rien de ce qu'on n'a pas lu.
export const TRESORERIE_INTRODUCTION = 'Ce que ton compte devrait devenir sur les 90 jours qui viennent : ton dernier solde '
  + 'contrôlé, plus ce que tes clients te doivent à l’échéance de leurs factures, moins tes impôts et tes cotisations à payer. '
  + 'Une estimation, pas une promesse : ce qui n’est pas compté est dit en dessous.'
// Sans la case « Ventes » (parcours du praticien, 18/12/2026) : un praticien qui ne facture pas depuis son espace lisait « tes
// clients… leurs factures », que rien ici ne compte pour lui.
export const TRESORERIE_INTRODUCTION_SANS_VENTES = 'Ce que ton compte devrait devenir sur les 90 jours qui viennent : ton '
  + 'dernier solde contrôlé, moins tes impôts et tes cotisations à payer. Une estimation, pas une promesse : ce qui n’est pas '
  + 'compté est dit en dessous.'
export const TRESORERIE_DROITS_ILLISIBLES = 'Ta trésorerie ne s’affiche pas : ton accès n’a pas pu être vérifié. Recharge la page.'
export const TRESORERIE_BANQUE_FERMEE = 'Ton cabinet n’a pas ouvert « Ma banque » dans ton espace : sans ton solde, ta trésorerie ne peut pas se calculer. Demande-lui de l’ouvrir.'
export const TRESORERIE_MUETTE = 'Ta trésorerie ne se calcule pas : une partie de ce qu’elle compte n’a pas pu être lue en '
  + 'entier, et un chiffre incomplet se lirait comme un vrai. Recharge la page.'
export const TRESORERIE_SOURCE_DU_SOLDE = 'Le solde final du dernier relevé dont ton cabinet a contrôlé le solde.'
export const TRESORERIE_PLUSIEURS_DATES = 'Tes comptes n’ont pas leur dernier relevé à la même date : la projection part de la plus ancienne.'
export const TRESORERIE_PREVISION = 'Prévision : un montant que personne n’a encore appelé — une estimation de ton organisme de '
  + 'cotisations (Urssaf, caisse de retraite), ou un impôt calculé sur un barème qui peut encore changer.'
export const TRESORERIE_SANS_MOUVEMENT = 'Ni encaissement attendu ni paiement au montant connu sur ces 90 jours.'
export const NON_COMPTE_VENTES_FERMEES = 'Ce que tes clients te doivent : ton cabinet n’a pas ouvert « Mes ventes » dans ton espace.'
export const NON_COMPTE_SANS_MONTANT = 'son montant n’est pas connu ici.'
export const NON_COMPTE_ACHATS = 'Ce que tu dois à tes fournisseurs : tes factures d’achat ne sont pas encore suivies ici.'
// Sans la case « Achats » : une phrase vraie, qui ne promet rien et ne dit rien de ce que l'accès ne lit pas.
export const NON_COMPTE_ACHATS_HORS_DE_L_ACCES = 'Ce que tu dois à tes fournisseurs : ton accès n’ouvre pas tes factures d’achat, elles ne sont pas comptées ici.'
export const NON_COMPTE_PREVISIONNEL_DU_CABINET = 'Le prévisionnel de ton cabinet : il ne te le montre pas encore ici.'
// « Rapproché », un mot de comptable, n'atteint plus l'écran du client (parcours téléphone du 04/12/2026) : « relié à sa
// facture ou à son échéance » dit la même chose dans ses mots.
export const NON_COMPTE_PAS_ENCORE_ENREGISTRE = 'Un paiement déjà reçu de ton client, ou déjà prélevé sur ton compte, mais pas '
  + 'encore enregistré ni relié à sa facture ou à son échéance : il peut figurer à la fois dans ton solde et dans ce calcul, et '
  + 'compter deux fois. Si tu en vois un, dis-le à ton cabinet.'

export function phraseDuDecouvert(date: string): string {
  return `Ton compte passerait à découvert le ${enLettres(date)} : parles-en à ton cabinet.`
}
export const NON_COMPTE_COTISATIONS_NON_ENREGISTREES = 'Tes cotisations sociales (Urssaf, caisse de retraite) des mois qui viennent : '
  + 'ton cabinet ne les a pas encore enregistrées, elles ne sont pas comptées ici.'
export const NON_COMPTE_PEUT_ETRE_PAYEE = 'peut-être déjà payée : un versement est noté, sans le prélèvement qui la paie sur '
  + 'ton relevé. Ton cabinet te le confirmera.'
// PLUSIEURS COMPTES AUX DERNIERS RELEVÉS DE DATES DIFFÉRENTES (ma-simulation#2, relecture adverse du 26/12/2026) : la projection
// part du plus ancien (`depart.au`), et ce qui a bougé après lui sur le compte au relevé plus récent EST dans le solde lu de ce
// compte. Le relevé lu ne dit pas ici à quel compte un mouvement appartient : « ni dans ton solde » serait une affirmation
// fausse, « peut-être » est la seule vraie. Les sommes restent dites, jamais comptées ; un seul compte (`datesDifferentes`
// faux), les phrases d'hier, à l'octet.
const PEUT_ETRE_DANS_LE_SOLDE = 'peut-être déjà dans ton solde (un de tes comptes a un relevé plus récent)'
export function nonComptePrelevee(le: string, datesDifferentes: boolean): string {
  return `déjà prélevée le ${enLettres(le)}, après ton dernier relevé contrôlé : ${datesDifferentes ? `${PEUT_ETRE_DANS_LE_SOLDE}, pas comptée ici` : 'ni dans ton solde, ni comptée ici'}.`
}
/** Une échéance de cotisation échue après le dernier relevé contrôlé, qu'aucun mouvement du relevé ne paie encore. Le prélèvement
 *  peut y être, importé sans être encore associé à l'échéance : la phrase ne dit que l'association qui manque (jourc-19#2). */
export function nonCompteEchueSansPrelevement(datesDifferentes: boolean): string {
  return `échue après ton dernier relevé contrôlé, aucun prélèvement de ton relevé ne lui est encore associé : ${datesDifferentes ? `${PEUT_ETRE_DANS_LE_SOLDE}, pas comptée ici` : 'ni dans ton solde, ni comptée ici'}. Ton cabinet te dira si elle est payée.`
}
/** La même, pour une échéance négative — un remboursement attendu de la caisse, jamais une somme à payer (jourc-19#3). */
export function nonCompteRemboursementEchu(datesDifferentes: boolean): string {
  return `remboursement attendu, échu après ton dernier relevé contrôlé, aucun mouvement de ton relevé ne lui est encore associé : ${datesDifferentes ? `${PEUT_ETRE_DANS_LE_SOLDE}, pas compté ici` : 'ni dans ton solde, ni compté ici'}. Ton cabinet te dira s’il est reçu.`
}
export const NON_COMPTE_ENCAISSE_PAS_ENCORE_AU_RELEVE = 'Chèques encaissés sur tes factures, pas encore au relevé : aucun '
  + 'mouvement de ton relevé ne les porte encore. Ni dans ton solde, ni comptés ici.'
export function nonCompteEncaisseDepuisLeReleve(au: string, datesDifferentes: boolean): string {
  return `Encaissé sur tes factures depuis le ${enLettres(au)}, date de ton dernier relevé contrôlé : ${datesDifferentes ? `${PEUT_ETRE_DANS_LE_SOLDE}, pas compté ici` : 'ni dans ton solde, ni compté ici'}.`
}
export function nonCompteEnRetard(nombre: number): string {
  return `${nombre === 1 ? 'Une facture en retard' : `${nombre} factures en retard`} : ${nombre === 1 ? 'son' : 'leur'} encaissement n’a plus de date sûre.`
}
export function nonCompteSansEcheance(nombre: number): string {
  return `${nombre === 1 ? 'Une facture' : `${nombre} factures`} sans date d’échéance.`
}
export function nonCompteApres(nombre: number): string {
  return `${nombre === 1 ? 'Une facture échue' : `${nombre} factures échues`} après ces 90 jours.`
}
export function nonCompteAchatsEnRetard(nombre: number): string {
  return `${nombre === 1 ? 'Une facture d’achat en retard' : `${nombre} factures d’achat en retard`} : tu ${nombre === 1 ? 'la dois' : 'les dois'} encore, mais la date de ${nombre === 1 ? 'son' : 'leur'} paiement n’est plus sûre.`
}
export function nonCompteAchatsSansEcheance(nombre: number): string {
  return `${nombre === 1 ? 'Une facture d’achat' : `${nombre} factures d’achat`} sans date d’échéance : tu ${nombre === 1 ? 'la dois' : 'les dois'} encore.`
}
export function nonCompteAchatsApres(nombre: number): string {
  return `${nombre === 1 ? 'Une facture d’achat échue' : `${nombre} factures d’achat échues`} après ces 90 jours.`
}
export function nonCompteAchatsSansMontant(nombre: number): string {
  return `${nombre === 1 ? 'Une facture d’achat dont le montant n’est pas lu' : `${nombre} factures d’achat dont le montant n’est pas lu`} : ${nombre === 1 ? 'elle n’est' : 'elles ne sont'} pas comptée${nombre === 1 ? '' : 's'} ici.`
}
export function nonCompteAvoirsDAchat(nombre: number): string {
  return nombre === 1
    ? 'Un avoir d’achat : ce qu’il te rend n’est pas compté ici.'
    : `${nombre} avoirs d’achat : ce qu’ils te rendent n’est pas compté ici.`
}
export function nonCompteAchatsPayesDepuisLeReleve(au: string, datesDifferentes: boolean): string {
  return `Payé sur tes factures d’achat depuis le ${enLettres(au)}, date de ton dernier relevé contrôlé : ${datesDifferentes ? `${PEUT_ETRE_DANS_LE_SOLDE}, pas compté ici` : 'ni dans ton solde, ni compté ici'}.`
}
export function nonCompteDepuisLeReleve(au: string): string {
  return `Ce qui est entré ou sorti de ton compte depuis le ${enLettres(au)}, date de ton dernier relevé contrôlé.`
}

/** « 13 novembre 2026 », « 1er décembre 2026 » : la date telle que l'échéancier la dit. */
export function enLettres(date: string): string {
  return dateEnLettres({ date, auMois: false })
}
