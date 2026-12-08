// LES FACTURES D'ACHAT RÉGLÉES PAR LE RELEVÉ, DITES AU CLIENT « ACHATS » (espace client, ligne 51.5, « Mes achats » ;
// ACHREG-Q2 (B), tranchée le 07/12/2026 : « la préparer maintenant et vous la présenter »). Module pur : le drapeau, les mots,
// la forme de la réponse. La lecture vit dans lib/achatsClientLecture.ts, l'écran dans pages/ClientAchats.tsx.
//
// LA MIGRATION, EN PRODUCTION DEPUIS LE 08/12/2026 (303, par l'outil, sur ACHREGQ2-migration (A)) : `achats_regles_par_le_releve`
// (supabase/schema/20261208052854_…, la préparée 38) — une fonction `security definer` qui juge l'accès (« Achats » et
// « Dossier ») avant toute lecture et ne rend qu'un tableau d'identifiants de pièces : jamais un montant, une date, un libellé
// ni un compte du relevé. Un élargissement d'une lecture du client, appliqué sur l'accord explicite du cabinet.
//
// LA RÈGLE, CELLE DE L'APPLICATION (`partsDesPaiements`, lib/rattachement.ts) : les mouvements rapprochés et les parts des
// virements groupés rapprochés qui citent la facture, leur somme signée non nulle, le reste au plus l'écart d'alignement
// (2 %, 5 € au plus, lib/alignementBanque.ts). achatsReglesParLeReleve.test.ts confronte la migration à ces règles, et la
// règle de la base, rejouée en centimes, à `partsDesPaiements` sur une batterie.

/**
 * Levé avec la migration (303, 08/12/2026), dans le commit qui range son fichier dans supabase/schema/. Baissé, « Mes achats »
 * ne demandait rien (`non_demandes`) et offrait « J'ai payé » partout, et l'onglet Accès taisait la lecture : l'état que
 * rejouent achatsClientLecture.test.ts (le drapeau forcé) et `ceQueDitLaCaseAchatsSelon` (le drapeau en paramètre).
 */
export const ACHATS_REGLES_PAR_LE_RELEVE_PREVUS = true

/** La fonction que la migration pose, et son refus (42501), le même pour tout appelant qui n'est pas l'accès attendu. */
export const FONCTION_DES_ACHATS_REGLES = 'achats_regles_par_le_releve'
export const REFUS_DES_ACHATS_REGLES = 'Accès refusé à ce dossier.'

/** Ce que « Mes achats » dit à la place de « J'ai payé », sur une facture que le relevé règle. */
export const REGLEE_PAR_LE_RELEVE = 'Ton cabinet l’a rapprochée d’un paiement de ton relevé : elle est réglée, « J’ai payé » ne '
  + 's’offre plus.'

/** Ce que « Mes achats » dit, une fois, quand cette lecture n'a pas abouti : les gestes restent ceux d'hier. */
export const ACHATS_REGLES_ILLISIBLES = 'Ce que ton relevé a réglé n’a pas pu être lu : « J’ai payé » s’offre sur chaque facture, '
  + 'comme avant.'

/** Ce que l'onglet Accès dit de plus sous la case « Achats », la migration en base (vouvoiement : le cabinet le lit). */
export const CE_QUE_LA_CASE_ACHATS_OUVRE_DU_RELEVE = 'Elle lui dit aussi, de chaque facture d’achat, si votre rapprochement du '
  + 'relevé l’a réglée : un oui ou un non, jamais un montant, une date, un libellé ni un compte de la banque.'

/** La lecture : rien demandé (le drapeau baissé d'avant la migration), illisible (avec son motif), ou les identifiants rendus. */
export type AchatsReglesLus =
  | { etat: 'non_demandes' }
  | { etat: 'illisibles'; motif: string }
  | { etat: 'lus'; ids: ReadonlySet<string> }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** La réponse de la fonction, ou nulle quand elle n'a pas la forme d'un tableau d'identifiants : rien ne se devine. */
export function achatsReglesDeLaReponse(data: unknown): ReadonlySet<string> | null {
  if (!Array.isArray(data)) return null
  if (!data.every((id): id is string => typeof id === 'string' && UUID.test(id))) return null
  return new Set(data)
}

/** La facture est-elle réglée par le relevé ? Seulement d'une lecture qui l'a dit : non demandée ou illisible, non. */
export function regleeParLeReleve(pieceId: string, lus: AchatsReglesLus): boolean {
  return lus.etat === 'lus' && lus.ids.has(pieceId)
}
