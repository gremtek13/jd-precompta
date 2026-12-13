import { pastilleEncaissement, type AvoirDUneFacture } from './encaissementsAffichage'
import type { EncaissementLu, FacturePourEncaissement, LigneDeFacture, PartLue } from './encaissementsFactures'
import { anneeDe, formatDate } from './format'
import type { FactureEmise } from './types'

// UNE FACTURE DÉJÀ PAYÉE À SON ÉMISSION SANS SON PAIEMENT AU REGISTRE DES ENCAISSEMENTS (MANQ2Q1-Q5 (A), réponse du cabinet du
// 12/12/2026 ; docs/conceptions/69-facture-deja-payee.md, § 2 et § 5). La case « déjà payée » ne dit que le cadre de la facture
// électronique (B2, S2 ou M2) ; elle n'écrit ni encaissement, ni statut, ni écriture. Le paiement s'enregistre au registre comme
// celui de toute facture (`enregistrer_encaissement`) : sans lui, la facture reste « À encaisser », relançable, sans le statut
// « Encaissée » (212) que la plateforme transmet, et, dans un dossier dont les factures font la vente, hors de la 2035.
//
// Une ATTENTION de la Vue d'ensemble et des préalables de la validation, jamais un refus : la case peut précéder de quelques jours
// l'enregistrement du paiement, et seul le cabinet sait si l'argent est arrivé. Le jugement est celui de la pastille de l'onglet
// Factures (`pastilleEncaissement`, ENC-Q1 (A) : ses avoirs validés déduits) — ni un autre calcul ni une autre lecture que celles
// de l'onglet (lib/ventesLecture.ts) : une facture que la pastille dit « Encaissée » se tait ici, et une qu'elle dit « À encaisser »
// ou « Encaissée en partie » se dit.
//
// MUET sur une lecture partielle des factures, de leurs lignes, du registre ou de ses parts (une liste tronquée ferait dire
// « À encaisser » d'une facture payée), comme le point des justificatifs de notes de frais : une attention ne suspend ni la
// Vue d'ensemble ni la validation. Muet aussi sur une facture datée du dernier exercice validé ou d'avant : son paiement, qui
// précède sa date d'émission, en est daté aussi — celui d'une facture SOURCE ne s'y enregistre plus (la frontière des
// encaissements, `garder_frontiere_des_encaissements`), et la vente d'une autre facture se compte par sa pièce, dans un exercice
// figé ; la pastille de l'onglet Factures le dit encore. Une facture datée d'après, elle, se dit dans tout exercice ouvert : son
// paiement peut dater de l'exercice qu'on valide (payée le 28 décembre, émise le 5 janvier).

/** Ce que les contrôles lisent : rien le drapeau `FACTURE_DEJA_PAYEE_PREVUE` baissé (la colonne n'est pas en base), ou les
 *  listes de l'onglet Factures, chacune avec son motif quand elle n'est pas entière. */
export type DejaPayeesDesControles =
  | { etat: 'sans_objet' }
  | {
    etat: 'lues'
    factures: readonly (FacturePourEncaissement & AvoirDUneFacture & Pick<FactureEmise, 'deja_payee'>)[]
    lignes: readonly LigneDeFacture[]
    encaissements: readonly EncaissementLu[]
    parts: readonly PartLue[]
    /** Le motif de la première liste lue en partie (les factures, puis les lignes, le registre ou ses parts), ou rien. */
    incomplete: string | null
  }

export const DEJA_PAYEES_SANS_OBJET: DejaPayeesDesControles = { etat: 'sans_objet' }

/** Une facture dite déjà payée que le registre ne solde pas : son numéro, sa date, et la pastille de l'onglet Factures. */
export interface DejaPayeeSansEncaissement {
  id: string
  numero: string | null
  dateEmission: string
  pastille: string
}

/**
 * Les factures VALIDÉES qui portent la case « déjà payée » et qu'il reste à encaisser — « À encaisser » ou « Encaissée en
 * partie » —, datées après le dernier exercice validé, dans l'ordre de leur date, puis de leur numéro. Vide sans objet ou sur
 * une lecture partielle.
 */
export function dejaPayeesSansEncaissement(
  lu: DejaPayeesDesControles,
  anneesValidees: readonly number[],
): DejaPayeeSansEncaissement[] {
  if (lu.etat !== 'lues' || lu.incomplete !== null) return []
  const frontiere = anneesValidees.length === 0 ? null : Math.max(...anneesValidees)
  const restent: DejaPayeeSansEncaissement[] = []
  for (const f of lu.factures) {
    if (f.deja_payee !== true || f.type !== 'facture' || f.statut !== 'validee') continue
    if (frontiere !== null && anneeDe(f.date_emission) <= frontiere) continue
    const pastille = pastilleEncaissement(f, lu.lignes, lu.encaissements, lu.parts, lu.factures)
    if (pastille === null || pastille.libelle === 'Encaissée') continue
    restent.push({ id: f.id, numero: f.numero, dateEmission: f.date_emission, pastille: pastille.libelle })
  }
  return restent.sort((a, b) => (a.dateEmission === b.dateEmission
    ? (a.numero ?? '').localeCompare(b.numero ?? '', 'fr') || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    : a.dateEmission < b.dateEmission ? -1 : 1))
}

/** Le libellé du point de la Vue d'ensemble, en gabarit accordé à son nombre (lib/pluriel.ts). */
export const LIBELLE_DEJA_PAYEES_SANS_ENCAISSEMENT = 'facture[s] dite[s] déjà payée[s] à [son|leur] émission sans [son|leur] '
  + 'paiement au registre des encaissements — à enregistrer comme celui de toute facture'

/** Le message du préalable de la validation (un avertissement), en gabarit accordé à son nombre. */
export const AVERTISSEMENT_DEJA_PAYEES_SANS_ENCAISSEMENT = 'facture[s] dite[s] déjà payée[s] à [son|leur] émission sans [son|leur] '
  + 'paiement au registre des encaissements : [elle reste|elles restent] « À encaisser » et relançable[s], sans le statut '
  + '« Encaissée » chez la plateforme, et, dans un dossier dont les factures font la vente, hors de la 2035 — le paiement '
  + 's’enregistre dans l’onglet Factures, comme celui de toute facture'

/** Le détail : chaque facture, sa date et sa pastille. */
export function detailDesDejaPayeesSansEncaissement(liste: readonly DejaPayeeSansEncaissement[]): string | undefined {
  if (liste.length === 0) return undefined
  return liste.map((f) => `${f.numero ?? 'Facture sans numéro'} du ${formatDate(f.dateEmission)} (${f.pastille})`).join(' ; ')
}
