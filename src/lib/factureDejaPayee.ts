import { REFUS_DE_LA_CASE_DEJA_PAYEE, cadreDUneFactureDejaPayee, cadreDeFacturation } from './factureCii'
import type { FactureEmise, NatureOperation } from './types'

// LA FACTURE DÉJÀ PAYÉE À SON ÉMISSION (MANQ2-Q1 (A), docs/conceptions/69-facture-deja-payee.md ; 10/12/2026). Une case que
// coche celui qui valide la facture — le cabinet, ou le client qui porte la case « Ventes » —, figée avec elle : vraie, la
// facture électronique part sous le cadre de facturation « déjà payée » (BT-23 : B2, S2 ou M2 selon la nature) au lieu de B1,
// S1 ou M1 (DGFiP, spécifications externes v3.2, annexe 7 v1.9, règle G1.02 ; annexe 1 v1.2, BT-23).
//
// La base pose et fige la case — migration n° 44, `facture_deja_payee`, collée par le cabinet le 14/12/2026, en production
// depuis (317 ; supabase/schema/20261212090200_facture_deja_payee.sql) :
// `enregistrer_facture` la reçoit sous la clé `deja_payee` (absente, un brouillon garde la sienne et une facture neuve la prend
// fausse), la refuse sur un avoir et sur une facture qui reprend un acompte ; la garde du gel la fige avec la facture validée ; la
// contrainte `factures_emises_deja_payee_d_une_facture` la refuse à un avoir écrit en direct. Ce module dit ses refus mot pour
// mot — confrontés par factureDejaPayee.test.ts au texte de la migration et aux refus du générateur de la facture électronique,
// qui les tient (`REFUS_DE_LA_CASE_DEJA_PAYEE`, bloc copié dans les deux fonctions qui transmettent) —, et ce que l'écran offre,
// dit et imprime.
//
// CE QUE LA CASE N'ÉCRIT PAS : aucun encaissement, aucun statut, aucune écriture. Le paiement d'une facture déjà payée
// s'enregistre au registre des encaissements comme celui de toute autre (`enregistrer_encaissement`) : c'est lui qui fait la 2035
// en trésorerie, la TVA exigible d'une prestation de services, « À encaisser », les relances et le statut « Encaissée » (212)
// que la plateforme transmet (DGFiP, dossier général v3.2, § 3.6.4 ; CGI, art. 269, 2-c et 290 A). Une facture cochée que le
// registre ne solde pas se dit en attention dans la Vue d'ensemble et avant la validation (MANQ2Q1-Q5 (A) ;
// lib/dejaPayeesSansEncaissement.ts), jamais refusée.
//
// LES RÉPONSES DU CABINET DU 12/12/2026 (conception, § 5) : le montant déjà payé (BT-113) au TTC et le net à payer (BT-115) à
// zéro (MANQ2Q1-Q1 (B) ; EN 16931, BR-CO-16), écrits par le générateur (lib/factureCii.ts) — le drapeau ne se lève qu'après un
// essai sur le bac à sable de Super PDP ; la case offerte sur la facture d'acompte comme sur toute facture, jamais cochée d'elle-
// même (Q2 (A)) ; « Facture déjà payée. » sous les totaux (Q3 (A)) ; l'échéance saisie comme sur toute facture, au jour du
// paiement (Q4 (A), la règle de lib/echeanceDeLaFacture.ts inchangée) ; l'attention (Q5 (A)).

/** La migration `facture_deja_payee` (n° 44) est en base depuis le 14/12/2026 (317), et le drapeau reste baissé : aucun écran
 *  n'offre ni n'imprime la case, et `enregistrer_facture` ne reçoit pas sa clé — une facture neuve la prend fausse, un brouillon
 *  garde la sienne ; l'en-tête, l'aperçu et le PDF d'hier, à l'octet ; les deux fonctions qui transmettent ne la lisent pas
 *  (`FACTURE_DEJA_PAYEE_EN_BASE`, que copiesFacturation.test.ts lie à ce drapeau), et la Vue d'ensemble et la validation ne
 *  lisent rien de plus (lib/dejaPayeesSansEncaissementLecture.ts). Il se lève avec la constante des deux fonctions, redéployées
 *  dans la même séance — et pas avant l'essai d'une facture cochée sur le bac à sable de Super PDP (MANQ2Q1-Q1 (B)). Les
 *  fonctions de ce module ne le lisent pas : leurs appelants le lisent (le formulaire, l'aperçu, le PDF, la lecture des
 *  contrôles), et leurs tests jouent ses deux états. */
export const FACTURE_DEJA_PAYEE_PREVUE = false

/** Les refus de la base (`enregistrer_facture`, n° 44, 317), mot pour mot, dans son ordre : la forme de la clé, l'avoir, la
 *  facture qui reprend un acompte. */
export const MOTS_DE_LA_CASE_DEJA_PAYEE = Object.freeze({
  forme: 'La case « déjà payée » ne reçoit que vrai ou faux.',
  avoir: REFUS_DE_LA_CASE_DEJA_PAYEE.avoir,
  reprise: REFUS_DE_LA_CASE_DEJA_PAYEE.reprise,
})

/** La mention que l'aperçu et la copie en PDF d'une facture déjà payée impriment sous ses totaux (MANQ2Q1-Q3 (A)). */
export const MENTION_DE_LA_FACTURE_DEJA_PAYEE = 'Facture déjà payée.'

// Une ligne telle qu'elle part : sa désignation toujours (ce qui fait d'elle une ligne, et du type autre chose qu'un type « faible »
// qu'une ligne d'acompte lue, sans reprise, ne rejoindrait pas), la facture qu'elle reprend quand elle en reprend une.
type LigneQuiPart = { readonly designation: string; readonly reprise_facture_id?: string | null }

const repriseUnAcompte = (lignes: readonly LigneQuiPart[]) => lignes.some((l) => l.reprise_facture_id != null)

/**
 * La case s'offre-t-elle ? Sur une facture — jamais un avoir — dont aucune ligne TELLE QU'ELLE PART ne reprend un acompte : là
 * exactement où la base l'accepte (ses deux refus, `MOTS_DE_LA_CASE_DEJA_PAYEE.avoir` et `.reprise`), si bien que l'écran ne
 * peut pas les faire naître et n'a pas à les redire. Une facture d'acompte la porte (MANQ2Q1-Q2 (A)), comme une facture tirée
 * d'un devis sans acompte.
 */
export function caseDejaPayeeOfferte(type: 'facture' | 'avoir', lignes: readonly LigneQuiPart[]): boolean {
  return type === 'facture' && !repriseUnAcompte(lignes)
}

/**
 * Ce que l'en-tête porte de la case, le drapeau levé : la clé toujours — fausse quand la case ne s'offre pas, si bien qu'un
 * brouillon qui la portait la perd, comme un champ caché. Le drapeau baissé, l'appelant n'en met aucune (l'en-tête d'hier).
 */
export function champDeLaCaseDejaPayee(offerte: boolean, cochee: boolean): { deja_payee: boolean } {
  return { deja_payee: offerte && cochee }
}

/** Les cadres que la case donne et remplace, selon la nature ; les trois, la nature à préciser. */
function cadres(nature: NatureOperation | '' | null): { deja: string; hier: string } {
  if (nature === 'biens' || nature === 'services' || nature === 'mixte') {
    return { deja: cadreDUneFactureDejaPayee(nature), hier: cadreDeFacturation(nature) }
  }
  return { deja: 'B2, S2 ou M2, selon la nature', hier: 'B1, S1 ou M1' }
}

/**
 * La phrase sous la case, dite avant le clic : le cadre qu'elle donne, le montant payé et le net à payer qu'elle transmet
 * (MANQ2Q1-Q1 (B)), qu'elle se fige à la validation, ce qu'elle n'écrit pas, et l'échéance, saisie comme sur toute facture au
 * jour du paiement (MANQ2Q1-Q4 (A)). Impersonnelle : le formulaire sert les deux espaces.
 */
export function phraseDeLaCaseDejaPayee(nature: NatureOperation | '' | null): string {
  const c = cadres(nature)
  return `Cochée, la facture se dit payée à son émission : sa facture électronique part sous le cadre « déjà payée » (${c.deja}) `
    + `au lieu de ${c.hier}, le montant payé égal au total TTC et le net à payer à zéro, et la case se fige avec la validation. `
    + 'Elle n’enregistre aucun encaissement : le paiement s’enregistre à part, comme celui de toute facture. L’échéance se saisit '
    + 'comme sur toute facture, au jour du paiement.'
}

/** Le paragraphe de la confirmation d'une validation, la case cochée ; `null` sinon. */
export function confirmationDeLaCaseDejaPayee(cochee: boolean, nature: NatureOperation | '' | null): string | null {
  if (!cochee) return null
  return `Elle se dit déjà payée : sa facture électronique partira sous le cadre « déjà payée » (${cadres(nature).deja}), son net `
    + 'à payer à zéro, et la case se figera avec elle. Aucun encaissement ne s’enregistre pour autant.'
}

/** La mention imprimée sous les totaux d'une facture déjà payée ; `null` pour toute autre. Le drapeau baissé, l'aperçu et le PDF
 *  ne l'appellent pas. */
export function mentionDeLaFactureDejaPayee(f: Pick<FactureEmise, 'type' | 'deja_payee'>): string | null {
  return f.type === 'facture' && f.deja_payee === true ? MENTION_DE_LA_FACTURE_DEJA_PAYEE : null
}

/**
 * LA RELANCE D'UNE FACTURE DITE DÉJÀ PAYÉE (MANQ2Q1-Q7 (A), réponse du cabinet du 14/12/2026). La case n'enregistre aucun
 * encaissement : tant que le paiement n'est pas au registre, la facture paraît en retard, et son e-mail de relance dirait qu'elle
 * n'est pas réglée, contre la mention imprimée dessus. La fenêtre de relance le dit avant le clic, sans rien refuser. Au cabinet ;
 * le client la lit par `pourLEspace` (lib/espaceVentes.ts, `REECRITURES_CLIENT`). Le drapeau baissé, l'appelant ne l'appelle pas.
 */
export function avisDeLaRelanceDUneFactureDejaPayee(f: Pick<FactureEmise, 'type' | 'deja_payee'>): string | null {
  return mentionDeLaFactureDejaPayee(f) === null ? null
    : 'Cette facture porte la mention « déjà payée » ; enregistrez son encaissement plutôt que de la relancer. La relance reste offerte.'
}
