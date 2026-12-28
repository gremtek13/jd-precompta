import { EMPREINTE_DU_RELEVE_PREVUE, estUneEmpreinteDeReleve } from './empreinteDuReleve'
import { SOLDE_D_OUVERTURE_PREVU } from './soldeDOuvertureDrapeau'
import type { EcritureBrouillon } from './types'

// LE SOLDE D'OUVERTURE D'UN COMPTE BANCAIRE AJOUTÉ DANS LES EXPORTS (BANQUE-NEUF-Q1 (A), conception 72, § 2, lot 3). Pur, sans
// réseau : ce que le FEC (lib/fec.ts, la sorte `solde-d-ouverture`), la piste d'audit et `absenceFec` (lib/pisteAudit.ts) lisent
// d'une ligne du brouillon qui cite un compte ajouté (`ecritures_brouillon.compte_bancaire_ajoute_id`, la préparée n° 69).
//
// Tout se tire de la LIGNE seule : sa date est le jour d'ouverture du compte (la base l'y écrit, `ecrire_solde_d_ouverture`), son
// libellé celui que la base recompose (« Solde d'ouverture du 512xxx au JJ/MM/AAAA »), jamais le libellé du compte (texte libre que
// le client « Banque » lit). Aucun paramètre ne s'ajoute aux moteurs.
//
// LE DRAPEAU BAISSÉ (`SOLDE_D_OUVERTURE_PREVU`), `estUneLigneDuSoldeDOuverture` rend toujours faux : la colonne n'est pas en base,
// aucune ligne ne la porte, et le FEC comme la piste d'audit restent ceux d'hier, à l'octet.

/** Une ligne du brouillon qui est le solde d'ouverture d'un compte ajouté, le drapeau levé seulement (il se lit à l'appel). */
export function estUneLigneDuSoldeDOuverture(e: Pick<EcritureBrouillon, 'compte_bancaire_ajoute_id'>): boolean {
  return SOLDE_D_OUVERTURE_PREVU && typeof e.compte_bancaire_ajoute_id === 'string' && e.compte_bancaire_ajoute_id !== ''
}

/**
 * La pièce du solde d'ouverture au FEC (PieceRef) et dans la piste d'audit : le relevé du compte qui commence au jour de l'écriture
 * (PieceDate), celui dont la base a lu le solde initial (conception 72, § 2).
 */
export function referenceDuSoldeDOuverture(date: string): string {
  return `Relevé au ${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`
}

// LE JUSTIFICATIF DU SOLDE D'OUVERTURE DANS LA PISTE D'AUDIT (BANQUENEUF3-Q1 (A), réponse du cabinet du 25/12/2026) : la piste cite
// le relevé dont la base a lu le solde initial — celui que `ecrire_solde_d_ouverture` (la préparée 69) retient : un relevé contrôlé
// du compte ajouté, qui boucle (`coherent`) et commence au jour de l'écriture (`periode_debut`) —, par sa période et son solde
// initial, LUS EN BASE (`controles_releves_bancaires`), jamais recomposés de la ligne. L'EMPREINTE DE SON FICHIER : la base n'en
// garde aucune (le contrôle ne garde que le nom du fichier, `source_fichier`, et aucune colonne ne relie un contrôle à un fichier
// déposé) ; la piste le dit plutôt que d'en deviner une — une colonne neuve gardée à l'import serait une migration (question au
// cabinet). Les relevés se lisent sur le clic de l'export, en entier (`lireTout`) ; lus en partie, l'export se refuse, comme pour les
// autres justificatifs. Absents (le drapeau baissé, ou un appelant qui ne les passe pas), la ligne le dit : « relevé hors du jeu
// chargé ».

/**
 * Ce que la piste lit d'un relevé contrôlé pour le citer. `empreinte_du_fichier` (BANQUENEUF4-Q1 (A), la préparée n° 191) : lue le
 * drapeau `EMPREINTE_DU_RELEVE_PREVUE` levé seulement — absente avant, la colonne n'étant pas en base.
 */
export interface ReleveCiteDuSoldeDOuverture {
  readonly id: string
  readonly compte_bancaire_id: string
  readonly periode_debut: string | null
  readonly periode_fin: string | null
  readonly solde_initial: number
  readonly coherent: boolean
  readonly empreinte_du_fichier?: string | null
}

/** Les relevés contrôlés du dossier, lus en entier pour la piste ; jamais une liste partielle (l'appelant refuse l'export). */
export type RelevesDesSoldesDOuverture = { readonly etat: 'lus'; readonly releves: readonly ReleveCiteDuSoldeDOuverture[] }

/** La phrase de l'empreinte, dite telle quelle : la base ne la garde pas (un contrôle d'avant la préparée n° 191, ou son drapeau baissé). */
export const EMPREINTE_DU_RELEVE_NON_GARDEE = 'empreinte de son fichier non gardée par la base'

const dateCourte = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
const euros = (n: number) => `${n.toFixed(2).replace('.', ',')} €`

/** Les relevés qui justifient cette ligne : ceux dont la base lit le solde initial (le compte, le jour, la cohérence). */
export function relevesDuSoldeDOuverture(
  e: Pick<EcritureBrouillon, 'date' | 'compte_bancaire_ajoute_id'>, releves: RelevesDesSoldesDOuverture,
): ReleveCiteDuSoldeDOuverture[] {
  return releves.releves
    .filter((r) => r.coherent && r.compte_bancaire_id === e.compte_bancaire_ajoute_id && r.periode_debut === e.date)
    .sort((a, b) => (a.periode_fin ?? '').localeCompare(b.periode_fin ?? '') || a.id.localeCompare(b.id))
}

/** La citation d'un relevé : sa période et son solde initial, tels que la base les garde. */
export function citationDUnReleve(r: ReleveCiteDuSoldeDOuverture): string {
  const periode = r.periode_debut && r.periode_fin
    ? `du ${dateCourte(r.periode_debut)} au ${dateCourte(r.periode_fin)}`
    : r.periode_debut ? `à partir du ${dateCourte(r.periode_debut)}` : 'période non gardée'
  return `relevé contrôlé ${periode}, solde initial ${euros(r.solde_initial)}`
}

// L'EMPREINTE GARDÉE À L'IMPORT (BANQUENEUF4-Q1 (A), la préparée n° 191, lib/empreinteDuReleve.ts). Le drapeau
// `EMPREINTE_DU_RELEVE_PREVUE` baissé, la citation est celle d'hier, à l'octet : les relevés cités, puis la phrase « non gardée » une
// fois, et aucune empreinte dans la colonne du justificatif. Levé, chaque relevé cité dit la sienne — « empreinte SHA-256 de son
// fichier <hex> », sinon « non gardée » (un contrôle d'avant la migration, que rien n'a rattrapé) —, et la colonne de l'empreinte du
// justificatif porte celles qui sont gardées, dans l'ordre des relevés cités, jointes comme les exemplaires d'une facture (« ; »).
// Une valeur hors de la forme que la base garde ne se cite jamais (la lecture la refuse avant, `lireLesRelevesDesSoldesDOuverture`).

/** La phrase de l'empreinte d'un relevé cité, le drapeau levé : la gardée, sinon « non gardée ». */
export function citationDeLEmpreinteDuReleve(empreinte: string | null | undefined): string {
  return estUneEmpreinteDeReleve(empreinte) ? `empreinte SHA-256 de son fichier ${empreinte}` : EMPREINTE_DU_RELEVE_NON_GARDEE
}

/** Ce que la piste écrit des relevés cités : la suite du justificatif (« : … », vide sans relevé cité), et l'empreinte du justificatif. */
export function citationDesRelevesDuSoldeDOuverture(
  cites: readonly ReleveCiteDuSoldeDOuverture[],
): { texte: string; empreinte: string | null } {
  if (cites.length === 0) return { texte: '', empreinte: null }
  if (!EMPREINTE_DU_RELEVE_PREVUE) {
    return { texte: ` : ${cites.map(citationDUnReleve).join(' ; ')} ; ${EMPREINTE_DU_RELEVE_NON_GARDEE}`, empreinte: null }
  }
  const gardees = cites.map((r) => r.empreinte_du_fichier).filter(estUneEmpreinteDeReleve)
  return {
    texte: ` : ${cites.map((r) => `${citationDUnReleve(r)}, ${citationDeLEmpreinteDuReleve(r.empreinte_du_fichier)}`).join(' ; ')}`,
    empreinte: gardees.length > 0 ? gardees.join(' ; ') : null,
  }
}
