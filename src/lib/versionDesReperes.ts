import { supabase } from './supabase'
import { messageErreur } from './messageErreur'
import { CONNEXION_COUPEE_EN_TETE, estUneCoupureDuReseau, gesteDuCabinetCoupe } from './coupureDuReseau'
import type { PrevisionnelBancaire } from './previsionnel'
import type { ReferenceAnnuelle, ReferencePosteAnnuel, SourceReference } from './types'
import { retenirLaVersionLue } from './versionLue'
import { COLONNE_DE_VERSION } from './versionTenueParLaBase'

// LA VERSION DES REPÈRES DE L'ESTIMATION ET DU PRÉVISIONNEL BANCAIRE, TENUE PAR LA BASE (RETVERS-Q1 (A), tranchée le 30/11/2026
// à la recommandation, le cabinet ayant demandé ce jour-là d'avancer en autonomie sur les recommandations). La migration
// `version_tenue_des_reperes_et_du_previsionnel` (supabase/schema/20261130191628_…, EN PRODUCTION depuis le 30/11/2026, 273,
// par l'outil) pose
// `updated_at` sur `references_annuelles` et `references_postes_annuels`, et fait tenir la colonne des trois tables — le
// prévisionnel compris, dont le navigateur écrivait lui-même l'instant — par le déclencheur de VERS-Q1.
//
// CE QUE LES ÉCRANS EN FONT, LE DRAPEAU LEVÉ : les cinq upserts de l'Estimation et du Financement (le repère saisi, le repère
// calculé, le détail par poste calculé, le poste saisi, le prévisionnel) remplaçaient la ligne de même clé sans la regarder,
// la dernière session l'emportant sans un mot. Ils deviennent la forme de lib/informationsDossier.ts : une mise à jour qui
// retient la ligne LUE (celle que l'écran affiche : le repère de l'année, le poste de l'année, le prévisionnel) par sa version,
// une insertion quand l'écran n'en a lu aucune. Aucune ligne rendue : « changée depuis, ou refusée », jamais un succès ; une
// ligne créée entre-temps fait refuser l'insertion par la contrainte unique (23505), dite de même. Une ligne lue sans sa
// version fait lever `retenirLaVersionLue`, et l'écran le dit, sans rien écrire. Le drapeau baissé, les écrans gardent le code
// d'hier, à l'identique : il reste, éprouvé, pour le retour de la migration (qui demande de baisser le drapeau avant). Le récit :
// HISTORIQUE.md, « 30/11/2026 — RETVERS-Q1 » et « RETVERS-Q1 EN PRODUCTION (273) ». versionDesReperes.test.ts confronte ce module
// au texte de la migration et joue ses deux états.

/** La migration `version_tenue_des_reperes_et_du_previsionnel` est en base. LEVÉ : en production depuis le 30/11/2026 (273). */
export const VERSION_DES_REPERES_PREVUE = true

/** Les trois tables dont la migration fait tenir `updated_at` par la base, en plus des cinq de VERS-Q1. */
export const TABLES_DES_REPERES = ['references_annuelles', 'references_postes_annuels', 'previsionnels_bancaires'] as const

/**
 * Ce qu'une modification retient de la ligne lue : sa version, que la base tient, et rien d'autre. Le formulaire d'un repère
 * n'est pas rempli par la ligne (il se saisit à blanc, ou se calcule) : ses colonnes ne diraient rien de ce que l'écran a vu ;
 * et la note d'hypothèses du prévisionnel, un texte libre, partirait dans l'adresse de la requête. La version couvre tout.
 */
export const COLONNES_RETENUES_DES_REPERES: readonly string[] = [COLONNE_DE_VERSION]

/** L'issue d'un enregistrement refusé : le message, et `changee` quand l'appelant doit relire. */
export interface RefusDUnRepere {
  message: string
  changee: boolean
}

/** Ce que l'écran dit quand le repère de l'année n'est plus celui qu'il a lu (ou que la base a écarté l'écriture). */
export const REPERE_CHANGE_DEPUIS =
  'Le repère de cette année a changé depuis sa lecture, ou la base a refusé de l’écrire : rien n’est enregistré. '
  + 'Les repères sont relus ; reprenez votre saisie sur eux.'

/** De même pour un poste du détail d'une année. */
export function posteChangeDepuis(poste: string): string {
  return `Le poste « ${poste} » de cette année a changé depuis sa lecture, ou la base a refusé de l’écrire : il n’est pas `
    + 'enregistré. Le détail par poste est relu ; reprenez votre saisie sur lui.'
}

/** De même pour le prévisionnel du dossier. */
export const PREVISIONNEL_CHANGE_DEPUIS =
  'Le prévisionnel a changé depuis sa lecture, ou la base a refusé de l’écrire : rien n’est enregistré. '
  + 'Il est relu ; reprenez vos hypothèses sur lui.'

/** Le repère de `annee` parmi ceux que l'écran a lus, ou `null` : la ligne qu'un enregistrement de cette année retient. */
export function repereLu(lus: readonly ReferenceAnnuelle[], annee: number): ReferenceAnnuelle | null {
  return lus.find((r) => r.annee === annee) ?? null
}

/** Le poste `poste` de `annee` parmi ceux que l'écran a lus (le libellé exact : la clé unique de la base), ou `null`. */
export function posteLu(lus: readonly ReferencePosteAnnuel[], annee: number, poste: string): ReferencePosteAnnuel | null {
  return lus.find((r) => r.annee === annee && r.poste === poste) ?? null
}

// UNE RÉPONSE PERDUE SE RELIT (relecture adverse de l'Estimation et du Financement, 12/12/2026). Partie sans réponse (connexion
// coupée), l'écriture a pu aboutir : l'écran disait la phrase commune, sans relire, et un second envoi, parti de la ligne d'avant,
// se heurtait à la sienne (« a changé depuis sa lecture », d'une écriture qui était la sienne). `changee` demande la relecture ;
// le message dit ce qui l'est peut-être, sans affirmer ni l'échec ni le succès.
function refusDeLaCoupure(erreur: unknown, peutEtre: string): RefusDUnRepere | null {
  return estUneCoupureDuReseau(erreur) ? { message: peutEtre, changee: true } : null
}

/** La phrase d'un repère ou d'un poste parti sans réponse : la liste se relit. */
function coupureDeLaListe(erreur: unknown, peutEtre: string): string {
  return gesteDuCabinetCoupe(erreur, peutEtre) ?? peutEtre
}

/** La phrase du prévisionnel parti sans réponse : il se relit, et se rouvre une fois le réseau revenu. */
export const PREVISIONNEL_PEUT_ETRE_ENREGISTRE = `${CONNEXION_COUPEE_EN_TETE} avant la réponse : le prévisionnel est peut-être `
  + 'enregistré. Rouvrez-le une fois le réseau revenu, avant de recommencer.'

/** Le refus d'une insertion : une ligne de la même clé créée depuis la lecture (23505) se dit « changée depuis ». */
function refusDeLInsertion(erreur: unknown, changeeDepuis: string, repli: string, peutEtre: string): RefusDUnRepere | null {
  if (!erreur) return null
  const coupure = refusDeLaCoupure(erreur, peutEtre)
  if (coupure) return coupure
  const doublon = typeof erreur === 'object' && (erreur as { code?: unknown }).code === '23505'
  return doublon ? { message: changeeDepuis, changee: true } : { message: messageErreur(erreur, repli), changee: false }
}

/** Le refus d'une mise à jour : son erreur, ou aucune ligne rendue — « changée depuis, ou refusée », jamais un succès. */
function refusDeLaModification(ecrite: unknown, erreur: unknown, changeeDepuis: string, repli: string, peutEtre: string): RefusDUnRepere | null {
  if (erreur) return refusDeLaCoupure(erreur, peutEtre) ?? { message: messageErreur(erreur, repli), changee: false }
  return ecrite ? null : { message: changeeDepuis, changee: true }
}

/** Les colonnes d'un repère annuel qu'un enregistrement écrit (le repère calculé ne touche pas au bénéfice déclaré). */
export interface ValeursDUnRepere {
  annee: number
  source: SourceReference
  chiffre_affaires: number | null
  total_cotisations_sociales: number | null
  resultat_net?: number | null
}

/** Enregistre le repère de `valeurs.annee` : la ligne lue de cette année modifiée, sa version retenue, sinon une insertion. */
export async function enregistrerRepereAnnuel(
  dossierId: string,
  valeurs: ValeursDUnRepere,
  lu: ReferenceAnnuelle | null,
): Promise<RefusDUnRepere | null> {
  const repli = 'Le repère n’a pas pu être enregistré.'
  const peutEtre = (erreur: unknown) => coupureDeLaListe(erreur, `le repère de ${valeurs.annee} est peut-être enregistré`)
  if (lu) {
    // L'année est la clé de la ligne lue : elle ne se réécrit pas.
    const { annee: _annee, ...modification } = valeurs
    const { data: ecrite, error } = await retenirLaVersionLue(
      supabase.from('references_annuelles').update(modification).eq('id', lu.id).eq('dossier_id', dossierId),
      lu as unknown as Record<string, unknown>,
      COLONNES_RETENUES_DES_REPERES,
    ).select('id').maybeSingle()
    return refusDeLaModification(ecrite, error, REPERE_CHANGE_DEPUIS, repli, peutEtre(error))
  }
  const { error } = await supabase.from('references_annuelles').insert({ dossier_id: dossierId, ...valeurs })
  return refusDeLInsertion(error, REPERE_CHANGE_DEPUIS, repli, peutEtre(error))
}

/** Les colonnes d'un poste du détail d'une année. */
export interface ValeursDUnPoste {
  annee: number
  poste: string
  montant: number
}

/** Enregistre un poste du détail : la ligne lue de cette année et de ce poste modifiée, sa version retenue, sinon une insertion. */
export async function enregistrerPosteAnnuel(
  dossierId: string,
  valeurs: ValeursDUnPoste,
  lu: ReferencePosteAnnuel | null,
): Promise<RefusDUnRepere | null> {
  const repli = 'Le poste n’a pas pu être enregistré.'
  const changeeDepuis = posteChangeDepuis(valeurs.poste)
  const peutEtre = (erreur: unknown) => coupureDeLaListe(erreur, `le poste « ${valeurs.poste} » de ${valeurs.annee} est peut-être enregistré`)
  if (lu) {
    // L'année et le libellé sont la clé de la ligne lue : seul le montant se réécrit.
    const { data: ecrite, error } = await retenirLaVersionLue(
      supabase.from('references_postes_annuels').update({ montant: valeurs.montant }).eq('id', lu.id).eq('dossier_id', dossierId),
      lu as unknown as Record<string, unknown>,
      COLONNES_RETENUES_DES_REPERES,
    ).select('id').maybeSingle()
    return refusDeLaModification(ecrite, error, changeeDepuis, repli, peutEtre(error))
  }
  const { error } = await supabase.from('references_postes_annuels').insert({ dossier_id: dossierId, ...valeurs })
  return refusDeLInsertion(error, changeeDepuis, repli, peutEtre(error))
}

/** L'issue du détail par poste calculé, enregistré poste par poste : combien sont écrits, et le premier refus, qui arrête la suite. */
export interface IssueDesPostes {
  ecrits: number
  refus: RefusDUnRepere | null
}

/**
 * Enregistre le détail par poste calculé d'une année, poste par poste, chacun contre la ligne lue de son poste. Le premier refus
 * arrête la suite : ce qui est écrit le reste (chaque poste est sa propre ligne, comme hier), et l'écran le dit avant de relire.
 */
export async function enregistrerPostesCalcules(
  dossierId: string,
  annee: number,
  totaux: ReadonlyMap<string, number>,
  lus: readonly ReferencePosteAnnuel[],
): Promise<IssueDesPostes> {
  let ecrits = 0
  for (const [poste, montant] of totaux) {
    const refus = await enregistrerPosteAnnuel(dossierId, { annee, poste, montant }, posteLu(lus, annee, poste))
    if (refus) return { ecrits, refus }
    ecrits++
  }
  return { ecrits, refus: null }
}

/** La phrase d'un détail par poste refusé en route : ce qui est déjà écrit, puis le refus. */
export function phraseDesPostesRefuses(issue: IssueDesPostes, total: number): string | null {
  if (!issue.refus) return null
  if (issue.ecrits === 0) return issue.refus.message
  return `${issue.ecrits} poste${issue.ecrits > 1 ? 's' : ''} sur ${total} enregistré${issue.ecrits > 1 ? 's' : ''} avant le refus. `
    + issue.refus.message
}

/** Les colonnes du prévisionnel qu'un enregistrement écrit : celles du formulaire, jamais `updated_at`, que la base tient. */
export type ValeursDuPrevisionnel = Omit<PrevisionnelBancaire, 'dossier_id' | 'updated_at'>

/** Enregistre le prévisionnel du dossier : la ligne lue modifiée, sa version retenue, sinon une insertion. */
export async function enregistrerPrevisionnel(
  dossierId: string,
  valeurs: ValeursDuPrevisionnel,
  lu: PrevisionnelBancaire | null,
): Promise<RefusDUnRepere | null> {
  const repli = 'Le prévisionnel n’a pas pu être enregistré.'
  if (lu) {
    const { data: ecrite, error } = await retenirLaVersionLue(
      supabase.from('previsionnels_bancaires').update(valeurs).eq('dossier_id', dossierId),
      lu as unknown as Record<string, unknown>,
      COLONNES_RETENUES_DES_REPERES,
    ).select('dossier_id').maybeSingle()
    return refusDeLaModification(ecrite, error, PREVISIONNEL_CHANGE_DEPUIS, repli, PREVISIONNEL_PEUT_ETRE_ENREGISTRE)
  }
  const { error } = await supabase.from('previsionnels_bancaires').insert({ dossier_id: dossierId, ...valeurs })
  return refusDeLInsertion(error, PREVISIONNEL_CHANGE_DEPUIS, repli, PREVISIONNEL_PEUT_ETRE_ENREGISTRE)
}
