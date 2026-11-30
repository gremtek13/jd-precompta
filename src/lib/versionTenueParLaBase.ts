// UNE COLONNE DE VERSION TENUE PAR LA BASE (VERS-Q1 (A), tranchée par le cabinet le 29/11/2026). La migration
// `version_tenue_par_la_base` (supabase/schema/20261130082310_…, en production depuis le 30/11/2026, 271, par l'outil) pose
// `updated_at` sur `dossiers` et `emprunts`, et un déclencheur qui la tient à chaque mise à jour sur les cinq tables que des
// formulaires larges réécrivent. Le drapeau levé, une mise à jour de ces tables retient AUSSI `updated_at` (`retenirLaVersionLue`,
// lib/versionLue.ts) : une colonne qu'un écran ajoute demain à son formulaire sans l'ajouter à sa retenue ne passe plus sans
// contrôle. Le récit : HISTORIQUE.md, « 29/11/2026 — VERS-Q1, SAUVQ1-Q1, RGPD5 ET PIECE-Q1 », « 30/11/2026 — RGPD5, VERS-Q1 ET
// RGPD5Q1-Q1 EN PRODUCTION (270 À 272) ». versionTenueParLaBase.test.ts confronte ce module au texte de la migration.

/** La migration `version_tenue_par_la_base` est en production (271, 30/11/2026). LEVÉ. */
export const VERSION_TENUE_PAR_LA_BASE_PREVUE = true

/** Les cinq tables dont la base tient `updated_at` à chaque mise à jour, la migration en base. */
export const TABLES_A_VERSION_TENUE = ['pieces', 'informations_dossier', 'emprunts', 'vehicules', 'dossiers'] as const

/** La colonne que la base tient. */
export const COLONNE_DE_VERSION = 'updated_at'

/**
 * Les colonnes qu'une mise à jour de `table` retient : celles de l'écran, plus `updated_at` quand la base la tient (`tenue`, le
 * drapeau par défaut) sur une des cinq tables. La ligne lue doit alors porter `updated_at` : `retenirLaVersionLue` lève sinon,
 * plutôt que de laisser passer une version qu'on croit retenue.
 */
export function colonnesRetenues(
  table: string,
  colonnes: readonly string[],
  tenue: boolean = VERSION_TENUE_PAR_LA_BASE_PREVUE,
): string[] {
  const liste = [...colonnes]
  if (tenue && (TABLES_A_VERSION_TENUE as readonly string[]).includes(table) && !liste.includes(COLONNE_DE_VERSION)) {
    liste.push(COLONNE_DE_VERSION)
  }
  return liste
}

/**
 * Ce qu'une mise à jour de ces tables relit de la ligne écrite (VERS-Q2, 30/11/2026) : son identifiant ET la version que la base
 * vient d'y poser. Un geste d'un champ qui retient `updated_at` doit garder la version rendue : sans elle, la saisie suivante
 * partirait de la version d'avant, et la base la refuserait comme « changée depuis ». La réponse de l'écriture suffit : aucune
 * relecture de plus.
 */
export const LIGNE_ECRITE_ET_SA_VERSION = `id, ${COLONNE_DE_VERSION}`

/** La version que la base a rendue avec la ligne écrite, ou nulle si la réponse ne la porte pas (une chaîne non vide seule). */
export function versionRendue(ligne: unknown): string | null {
  if (ligne === null || typeof ligne !== 'object') return null
  const valeur = (ligne as Record<string, unknown>)[COLONNE_DE_VERSION]
  return typeof valeur === 'string' && valeur !== '' ? valeur : null
}
