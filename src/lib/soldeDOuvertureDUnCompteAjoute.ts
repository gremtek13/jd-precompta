// LE SOLDE D'OUVERTURE D'UN COMPTE BANCAIRE AJOUTÉ (BANQUE-NEUF-Q1 (A), décision du cabinet du 21/12/2026 ; conception 72,
// docs/conceptions/72-solde-d-ouverture-d-un-compte-ajoute.md). Un compte qui entre au dossier après la validation d'une année,
// et dont le premier relevé part d'un solde non nul, ouvre son 512 à zéro : ce solde n'est dans aucun compte, et l'écart au relevé
// du 31 décembre retient la validation (`banque-au-releve-retenue`) sans remède. Le geste écrit, au jour où le compte entre au
// dossier (sa date d'ouverture), le solde initial du relevé contrôlé qui commence ce jour, au 512 où sa banque s'écrit ce jour,
// face au compte de l'exploitant (PCG, art. 1211-10 : un apport).
//
// Ce module redit, en centimes entiers, ce que la préparée n° 69 (`solde_d_ouverture_d_un_compte_ajoute`) recompose et refuse —
// `solde_d_ouverture_attendu`, puis le clic `ecrire_solde_d_ouverture` —, dans le même ordre et sous les mêmes mots : la
// confrontation au texte de la migration et les cas de son essai (supabase/essais/soldeDOuvertureDUnCompteAjoute.sql) sont dans
// soldeDOuvertureDUnCompteAjoute.test.ts. Il dit aussi l'état du brouillon et ce que la validation en retient (le préalable
// `soldes-d-ouverture-a-reprendre`, lot 3, aux mots d'ici). Pur : ni lecture ni écriture ; ses appelants ne se branchent
// que sous `SOLDE_D_OUVERTURE_PREVU` (levé le 29/12/2026, la n° 69 en production, 349).

import { exerciceFige } from './banqueClient'
import { dateDite, formuler, type CompteBancaire, type RefusDeLaBase, type RefusDit } from './comptesBancaires'
import { formatMoney } from './format'
import type { ControleReleveBancaire, SensEcriture } from './types'

// Le drapeau de la n° 69, une feuille (lib/soldeDOuvertureDrapeau.ts) : LEVÉ le 29/12/2026.
export { SOLDE_D_OUVERTURE_PREVU } from './soldeDOuvertureDrapeau'

/** Les refus de `solde_d_ouverture_attendu`, dans son ordre, aux mots de la base (`%` : les valeurs posées). */
export const REFUS_DU_SOLDE_D_OUVERTURE: readonly RefusDeLaBase[] = [
  { cle: 'compte', code: '23503', modele: "Ce compte bancaire n'est pas un compte de ce dossier." },
  { cle: 'principal', code: '23514', modele: "Le compte principal suit le compte de banque du plan : son solde d'ouverture est l'ouverture du dossier (la balance reprise, ou les soldes reportés)." },
  { cle: 'engagement', code: '23514', modele: "Le solde d'ouverture d'un compte ajouté ne s'écrit, pour l'instant, que dans un dossier tenu en trésorerie." },
  { cle: 'sans_ouverture', code: '23514', modele: "Le compte bancaire « % » ne dit pas sa date d'ouverture : la dire dans sa fiche, le jour où il entre au dossier, avant d'écrire son solde d'ouverture." },
  { cle: 'fige', code: '23514', modele: "% : le compte bancaire « % », ouvert le %, y est tenu, et son solde d'ouverture ne s'y écrit plus ; s'il n'entre au dossier qu'après, dire ce jour dans sa fiche." },
  { cle: 'a_la_reprise', code: '23514', modele: 'Le compte bancaire « % » est ouvert le %, au plus tard le jour de la balance reprise (%) : son solde est celui de la reprise.' },
  { cle: 'inconnu', code: '23514', modele: "Aucun relevé contrôlé du compte bancaire « % » qui boucle ne commence le %, sa date d'ouverture : importer ce relevé, ou dire dans sa fiche le jour où commence son premier relevé, avant d'écrire son solde d'ouverture." },
  { cle: 'plusieurs', code: '23514', modele: "Les relevés du compte bancaire « % » qui commencent le % disent des soldes d'ouverture différents : l'un d'eux ne dit pas le bon, et son solde d'ouverture ne s'écrit pas." },
]

/** Les refus propres au clic (`ecrire_solde_d_ouverture`), dans son ordre ; ceux de la recomposition viennent entre `fige_ecrit`
 *  et `non_conforme`, pour une composition non vide seulement. */
export const REFUS_DU_CLIC: readonly RefusDeLaBase[] = [
  { cle: 'acces', code: '42501', modele: 'Accès refusé à ce dossier.' },
  { cle: 'compte', code: '23503', modele: "Ce compte bancaire n'est pas un compte de ce dossier." },
  { cle: 'incomplet', code: '22023', modele: "Le solde d'ouverture proposé est incomplet." },
  { cle: 'fige_ecrit', code: '23514', modele: "% : le solde d'ouverture du compte bancaire « % » ne change plus." },
  { cle: 'non_conforme', code: '22023', modele: "Le solde d'ouverture proposé n'est pas celui que le relevé du % commande : le recomposer." },
]

/** Les refus de la garde, aux mots de la base. */
export const REFUS_DE_LA_GARDE_DU_SOLDE: readonly RefusDeLaBase[] = [
  { cle: 'retrait', code: '42501', modele: "Le solde d'ouverture d'un compte bancaire ne se retire que par sa fonction." },
  { cle: 'modification', code: '42501', modele: "Le solde d'ouverture d'un compte bancaire ne se modifie pas : il se recompose." },
  { cle: 'ecriture', code: '42501', modele: "Le solde d'ouverture d'un compte bancaire ne s'écrit que par sa fonction." },
  { cle: 'dossier', code: '23503', modele: "Le compte bancaire d'un solde d'ouverture est un compte de son dossier." },
]

const refus = (cle: string, ...valeurs: readonly string[]): RefusDit =>
  formuler(REFUS_DU_SOLDE_D_OUVERTURE.find((r) => r.cle === cle) as RefusDeLaBase, ...valeurs)

/** Le libellé des deux lignes : le 512 propre du compte et son jour d'ouverture, jamais son libellé (texte libre que le client
 *  « Banque » lit). Celui de la migration (`format('Solde d''ouverture du %s au %s', …)`). */
export function libelleDuSoldeDOuverture(compte: string, jour: string): string {
  return `Solde d'ouverture du ${compte} au ${dateDite(jour)}`
}

export type CompteDuSoldeDOuverture = Pick<CompteBancaire, 'id' | 'libelle' | 'principal' | 'compte' | 'compte_propre_depuis' | 'ouvert_le'>
export type ReleveDuSoldeDOuverture = Pick<ControleReleveBancaire, 'compte_bancaire_id' | 'solde_initial' | 'periode_debut' | 'coherent'>

/** Ce que la recomposition lit, chaque liste lue en entier. */
export interface EntreesDuSoldeDOuverture {
  compte: CompteDuSoldeDOuverture
  modeComptable: 'tresorerie' | 'engagement'
  /** Les exercices validés du dossier. */
  anneesValidees: readonly number[]
  /** Les dates des à-nouveaux de la balance reprise (vide sans reprise). */
  datesDeLaReprise: readonly string[]
  /** Les relevés contrôlés du dossier, tous comptes. */
  releves: readonly ReleveDuSoldeDOuverture[]
  /** Les comptes des rôles `banque` et `exploitant` du plan du dossier (`compte_du_role`). */
  compteDeLaBanque: string
  compteDeLExploitant: string
}

export interface LigneDuSoldeDOuverture {
  compte: string
  sens: SensEcriture
  centimes: number
  libelle: string
}

export type SoldeDOuvertureAttendu =
  | { etat: 'rien' }
  | { etat: 'lignes'; date: string; lignes: LigneDuSoldeDOuverture[] }
  | { etat: 'refus'; refus: RefusDit }

/** Des euros de la base (numeric(12,2)) en centimes entiers exacts. */
const centimesDe = (euros: number) => Math.round(euros * 100)

/** Ce que `solde_d_ouverture_attendu` rend ou refuse, pour un compte de son dossier (le refus `compte` n'appartient qu'à la base). */
export function soldeDOuvertureAttendu(e: EntreesDuSoldeDOuverture): SoldeDOuvertureAttendu {
  const c = e.compte
  if (c.principal) return { etat: 'refus', refus: refus('principal') }
  if (e.modeComptable !== 'tresorerie') return { etat: 'refus', refus: refus('engagement') }
  if (!c.ouvert_le) return { etat: 'refus', refus: refus('sans_ouverture', c.libelle) }
  const jour = c.ouvert_le
  const annee = Number(jour.slice(0, 4))
  if (e.anneesValidees.length > 0 && jour <= `${Math.max(...e.anneesValidees)}-12-31`) {
    return { etat: 'refus', refus: refus('fige', exerciceFige(annee, e.anneesValidees), c.libelle, dateDite(jour)) }
  }
  const reprise = e.datesDeLaReprise.reduce<string | null>((m, d) => (m === null || d > m ? d : m), null)
  if (reprise !== null && jour <= reprise) return { etat: 'refus', refus: refus('a_la_reprise', c.libelle, dateDite(jour), dateDite(reprise)) }
  const duJour = e.releves.filter((r) => r.compte_bancaire_id === c.id && r.periode_debut === jour && r.coherent)
  if (duJour.length === 0) return { etat: 'refus', refus: refus('inconnu', c.libelle, dateDite(jour)) }
  const soldes = new Set(duJour.map((r) => centimesDe(r.solde_initial)))
  if (soldes.size > 1) return { etat: 'refus', refus: refus('plusieurs', c.libelle, dateDite(jour)) }
  const centimes = [...soldes][0]
  if (centimes === 0) return { etat: 'rien' }
  const banque = c.compte_propre_depuis !== null && jour < c.compte_propre_depuis ? e.compteDeLaBanque : (c.compte as string)
  const libelle = libelleDuSoldeDOuverture(c.compte as string, jour)
  const sens: SensEcriture = centimes > 0 ? 'debit' : 'credit'
  return {
    etat: 'lignes',
    date: jour,
    lignes: [
      { compte: banque, sens, centimes: Math.abs(centimes), libelle },
      { compte: e.compteDeLExploitant, sens: sens === 'debit' ? 'credit' : 'debit', centimes: Math.abs(centimes), libelle },
    ],
  }
}

/** Une ligne du brouillon, telle que l'état la lit. */
export interface LigneEcriteDuSoldeDOuverture {
  date: string
  compte: string
  sens: SensEcriture
  montant: number
  libelle: string
  compte_bancaire_ajoute_id?: string | null
}

export type EtatDuSoldeDOuverture =
  | { etat: 'sans_objet' }
  | { etat: 'a_ecrire' | 'a_jour' | 'a_reecrire'; date: string; lignes: LigneDuSoldeDOuverture[] }
  | { etat: 'a_retirer'; refus: RefusDit | null }
  | { etat: 'retenu'; refus: RefusDit }
  | { etat: 'fige' }

const cle = (l: { date: string; compte: string; sens: string; centimes: number; libelle: string }) =>
  `${l.date}|${l.compte}|${l.sens}|${l.centimes}|${l.libelle}`

/** Les refus qui disent que le geste n'est pas pour ce compte : rien à en dire, sans ligne écrite. */
const HORS_DU_GESTE = new Set(['principal', 'engagement', 'fige', 'a_la_reprise'])

/**
 * Ce que le brouillon porte du solde d'ouverture d'un compte, au regard de ce que son relevé commande : les lignes qui citent le
 * compte (sa source), comparées en multiensemble, date comprise, à l'écriture attendue. Écrites dans un exercice validé : figé, rien
 * à faire. Sans ligne, un refus qui n'est pas du geste (le principal, l'engagement, un compte d'un exercice validé ou de la reprise)
 * est sans objet, un autre se dit (`retenu`) ; avec des lignes, un refus ou un solde nul les dit à retirer.
 */
export function etatDuSoldeDOuverture(
  attendu: SoldeDOuvertureAttendu,
  brouillon: readonly LigneEcriteDuSoldeDOuverture[],
  compteId: string,
  anneesValidees: readonly number[],
): EtatDuSoldeDOuverture {
  const ecrites = brouillon.filter((l) => l.compte_bancaire_ajoute_id === compteId)
  const frontiere = anneesValidees.length > 0 ? `${Math.max(...anneesValidees)}-12-31` : null
  if (frontiere !== null && ecrites.some((l) => l.date <= frontiere)) return { etat: 'fige' }
  if (attendu.etat === 'refus') {
    if (ecrites.length > 0) return { etat: 'a_retirer', refus: attendu.refus }
    return HORS_DU_GESTE.has(attendu.refus.cle) ? { etat: 'sans_objet' } : { etat: 'retenu', refus: attendu.refus }
  }
  if (attendu.etat === 'rien') return ecrites.length === 0 ? { etat: 'sans_objet' } : { etat: 'a_retirer', refus: null }
  if (ecrites.length === 0) return { etat: 'a_ecrire', date: attendu.date, lignes: attendu.lignes }
  const a = attendu.lignes.map((l) => cle({ ...l, date: attendu.date })).sort()
  const b = ecrites.map((l) => cle({ ...l, centimes: centimesDe(l.montant) })).sort()
  const egal = a.length === b.length && a.every((k, i) => k === b[i])
  return { etat: egal ? 'a_jour' : 'a_reecrire', date: attendu.date, lignes: attendu.lignes }
}

/** Le geste porte l'ouverture du compte : le préalable `ouverture-sans-reprise` ne le nomme plus (lot 3). */
export function ouvertureDuComptePorteeParLeGeste(etat: EtatDuSoldeDOuverture): boolean {
  return etat.etat === 'a_ecrire' || etat.etat === 'a_jour' || etat.etat === 'a_reecrire'
}

/** Les mots du préalable `soldes-d-ouverture-a-reprendre` (lot 3) : ce que la validation de l'exercice `annee` retient, sinon nul.
 *  Une écriture à écrire ou à réécrire retient l'exercice de son jour ; à retirer, celui de ses lignes. Un refus sans ligne
 *  (`retenu`) ne retient rien de plus : la couverture du relevé et le 31 décembre le disent déjà. */
export function retenueALaValidation(
  etat: EtatDuSoldeDOuverture,
  compte: Pick<CompteDuSoldeDOuverture, 'libelle'>,
  brouillon: readonly LigneEcriteDuSoldeDOuverture[],
  compteId: string,
  annee: number,
): string | null {
  const dansLAnnee = (date: string) => Number(date.slice(0, 4)) === annee
  if (etat.etat === 'a_ecrire' && dansLAnnee(etat.date)) {
    return `Le compte bancaire « ${compte.libelle} » entre au dossier le ${dateDite(etat.date)} avec un solde de ${formatMoney((etat.lignes[0].sens === 'debit' ? etat.lignes[0].centimes : -etat.lignes[0].centimes) / 100)} à son relevé : son solde d'ouverture n'est pas écrit (Informations, « Comptes bancaires »).`
  }
  const ecritesDansLAnnee = brouillon.some((l) => l.compte_bancaire_ajoute_id === compteId && dansLAnnee(l.date))
  if (etat.etat === 'a_reecrire' && (dansLAnnee(etat.date) || ecritesDansLAnnee)) {
    return `Le solde d'ouverture du compte bancaire « ${compte.libelle} » n'est plus celui que son relevé du ${dateDite(etat.date)} commande : le réécrire.`
  }
  if (etat.etat === 'a_retirer' && ecritesDansLAnnee) {
    return `Un solde d'ouverture est écrit pour le compte bancaire « ${compte.libelle} », que son relevé ne commande plus${etat.refus ? ` (${etat.refus.message})` : ''} : le retirer.`
  }
  return null
}

/** Les arguments du clic, tirés de l'écriture attendue (une composition vide retire). */
export function argumentsDuSoldeDOuverture(dossierId: string, compteId: string, attendu: SoldeDOuvertureAttendu | null) {
  return {
    p_dossier_id: dossierId,
    p_compte_bancaire_id: compteId,
    p_ecritures: attendu?.etat === 'lignes'
      ? attendu.lignes.map((l) => ({ compte: l.compte, sens: l.sens, montant: l.centimes / 100, libelle: l.libelle }))
      : [],
  }
}

// ── Le lot 3 : les comptes du dossier, la validation, la carte (conception 72, § 4 et § 6) ──────────────────────────────────
// Les questions BANQUENEUF-Q1 à Q5 ne sont pas encore tranchées : ce lot suit la RECOMMANDATION de la conception sur chacune —
// Q1 (A), le principal hors du geste (`principal`, sans objet) ; Q2 (A), l'engagement refusé (`engagement`, sans objet) ; Q3 (A),
// le jour d'entrée est la date d'ouverture déclarée et un relevé qui commence ce jour ; Q4 (B), aucun filet en base, la retenue
// d'écran seule (`soldes-d-ouverture-a-reprendre`) ; Q5 (A), la date d'ouverture d'un compte dont le solde est figé ne se change
// plus à l'écran (`dateDOuvertureFigee`), la base ne le refusant pas encore.

/** Ce que les soldes d'ouverture de tous les comptes du dossier lisent, chaque liste lue en entier. */
export interface EntreesDesSoldesDOuverture extends Omit<EntreesDuSoldeDOuverture, 'compte'> {
  comptes: readonly CompteDuSoldeDOuverture[]
  /** Les lignes du brouillon (toutes, ou celles qui citent un compte ajouté : l'état ne lit qu'elles). */
  brouillon: readonly LigneEcriteDuSoldeDOuverture[]
}

export interface SoldeDOuvertureDUnCompte {
  compte: CompteDuSoldeDOuverture
  attendu: SoldeDOuvertureAttendu
  etat: EtatDuSoldeDOuverture
}

/** Le solde d'ouverture de chaque compte du dossier : ce que son relevé commande, et ce que le brouillon en porte. */
export function soldesDOuvertureDesComptes(e: EntreesDesSoldesDOuverture): SoldeDOuvertureDUnCompte[] {
  return e.comptes.map((compte) => {
    const attendu = soldeDOuvertureAttendu({ ...e, compte })
    return { compte, attendu, etat: etatDuSoldeDOuverture(attendu, e.brouillon, compte.id, e.anneesValidees) }
  })
}

/** Les mots du préalable `soldes-d-ouverture-a-reprendre` pour l'exercice `annee`, un par compte qui le retient. */
export function retenuesDesSoldesDOuverture(
  soldes: readonly SoldeDOuvertureDUnCompte[], brouillon: readonly LigneEcriteDuSoldeDOuverture[], annee: number,
): string[] {
  return soldes.flatMap((s) => {
    const r = retenueALaValidation(s.etat, s.compte, brouillon, s.compte.id, annee)
    return r === null ? [] : [r]
  })
}

/** Le message du préalable (bloquant) : la validation ne fige pas une banque dont un compte ajouté ouvre à zéro. */
export const MESSAGE_DES_SOLDES_D_OUVERTURE_A_REPRENDRE =
  "Le solde d'ouverture d'un compte bancaire ajouté n'est pas à jour : sans lui, le 512 de ce compte part de zéro et s'écarte de son relevé."
export const DETAIL_DES_SOLDES_D_OUVERTURE_A_REPRENDRE =
  "Dans Informations du dossier, la carte « Comptes bancaires » l'écrit, le réécrit ou le retire d'un clic, sur la ligne du compte."

const montantSigne = (lignes: readonly LigneDuSoldeDOuverture[]) =>
  (lignes[0].sens === 'debit' ? lignes[0].centimes : -lignes[0].centimes) / 100

/** Le geste que la carte offre sur la ligne d'un compte, ou rien : écrire, réécrire, retirer (une composition vide). */
export type GesteDuSoldeDOuverture = { libelle: string; compose: 'attendu' | 'vide' } | null

export function gesteDuSoldeDOuverture(s: SoldeDOuvertureDUnCompte): GesteDuSoldeDOuverture {
  switch (s.etat.etat) {
    case 'a_ecrire': return { libelle: `Écrire le solde d’ouverture de « ${s.compte.libelle} »`, compose: 'attendu' }
    case 'a_reecrire': return { libelle: `Réécrire le solde d’ouverture de « ${s.compte.libelle} »`, compose: 'attendu' }
    case 'a_retirer': return { libelle: `Retirer le solde d’ouverture de « ${s.compte.libelle} »`, compose: 'vide' }
    default: return null
  }
}

/** Ce que la ligne d'un compte dit de son solde d'ouverture, avant tout clic ; rien pour un compte que le geste ne concerne pas. */
export function etatDitDuSoldeDOuverture(s: SoldeDOuvertureDUnCompte): string | null {
  const e = s.etat
  switch (e.etat) {
    case 'sans_objet': return null
    case 'fige': return "Son solde d'ouverture est écrit dans un exercice validé : il ne change plus."
    case 'retenu': return `Son solde d'ouverture ne s'écrit pas : ${e.refus.message}`
    case 'a_retirer': return `Un solde d'ouverture est écrit pour ce compte, que son relevé ne commande plus${e.refus ? ` : ${e.refus.message}` : ' (le relevé du jour part de zéro)'}. Le retirer.`
    case 'a_jour': return `Son solde d'ouverture est écrit au ${dateDite(e.date)} : ${formatMoney(montantSigne(e.lignes))}, à jour.`
    case 'a_reecrire': return `Son solde d'ouverture écrit n'est plus celui que son relevé du ${dateDite(e.date)} commande (${formatMoney(montantSigne(e.lignes))}) : le réécrire.`
    case 'a_ecrire': return `Il entre au dossier le ${dateDite(e.date)} avec un solde de ${formatMoney(montantSigne(e.lignes))} à son relevé : son solde d'ouverture n'est pas écrit.`
  }
}

/** La confirmation du geste : le jour, le relevé, le montant, le 512 et le compte de l'exploitant, et ce qu'elle n'établit pas. */
export function confirmationDuSoldeDOuverture(s: SoldeDOuvertureDUnCompte): string | null {
  const e = s.etat
  if (e.etat === 'a_retirer') {
    return `Retirer le solde d'ouverture écrit pour le compte « ${s.compte.libelle} » ? Ses deux lignes quittent le brouillon ; `
      + 'le 512 de ce compte repartira de zéro.'
  }
  if (e.etat !== 'a_ecrire' && e.etat !== 'a_reecrire') return null
  const [banque, exploitant] = e.lignes
  const solde = montantSigne(e.lignes)
  return `${e.etat === 'a_reecrire' ? 'Réécrire' : 'Écrire'} le solde d'ouverture du compte « ${s.compte.libelle} » au ${dateDite(e.date)}, `
    + `jour de son ouverture : le relevé contrôlé qui commence ce jour part d'un solde de ${formatMoney(solde)}. `
    + `${formatMoney(banque.centimes / 100)} au ${banque.sens === 'debit' ? 'débit' : 'crédit'} du ${banque.compte}, face au `
    + `${exploitant.compte} (compte de l'exploitant) : ${solde > 0 ? "un apport de l'exploitant" : "un découvert repris par l'exploitant"}, `
    + `ni recette ni dépense.${e.etat === 'a_reecrire' ? ' Il remplace celui qui est écrit.' : ''} `
    + "Si cet argent vient d'un autre compte du dossier (un virement interne), ou si le compte servait l'activité avant ce jour, "
    + "ne pas l'écrire : importer ses relevés depuis le jour où il sert l'activité, et dire ce jour dans sa fiche."
}

/** BANQUENEUF-Q5 (A), règle d'écran : la date d'ouverture d'un compte dont le solde d'ouverture est figé ne se change plus. */
export function dateDOuvertureFigee(s: SoldeDOuvertureDUnCompte | undefined): string | null {
  return s?.etat.etat === 'fige'
    ? "Sa date d'ouverture porte son solde d'ouverture, écrit dans un exercice validé : elle ne se change plus."
    : null
}
