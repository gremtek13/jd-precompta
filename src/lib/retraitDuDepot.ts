// LE FICHIER DÉPOSÉ, QUAND SA LIGNE N'EST PAS ÉCRITE : LE RETIRER OU NON, ET CE QUE LE STOCKAGE A VRAIMENT RETIRÉ. Module pur,
// sans client de la base : les écrans le lisent par lib/stockage.ts (`refusRenduParLaBase`, `retirerEtVerifier`), et deux Edge
// Functions auto-portées en portent une COPIE (voir le bloc ci-dessous).

// ── DÉBUT COPIE retraitDuDepot ───────────────────────────────────────────────────────────────────────────────────────
// UN FICHIER DÉPOSÉ NE SE RETIRE QUE SUR UN REFUS RENDU PAR LA BASE, ET SON RETRAIT SE VÉRIFIE (la règle des écrans depuis le
// 28/11/2026 et DEPOT-CLIENT-Q1 ; portée aux Edge Functions par DEPOT-EDGE-Q1 (A), 01/12/2026, tranchée en autonomie sur la
// recommandation, à la demande du cabinet du 30/11/2026). L'original vit dans src/lib/retraitDuDepot.ts ; il est copié À
// L'IDENTIQUE dans receive-email et plateforme-agreee, auto-portées, et retraitDuDepotCopie.test.ts compare les copies au
// caractère près et les exécute contre l'original.

/**
 * L'erreur est-elle un REFUS que la base a rendu (une erreur PostgREST qui porte un code : 42501, P0001, 23514, 23505…) ? Seule
 * une réponse dit que rien n'a été écrit, et autorise à retirer le fichier déposé juste avant ; une coupure, un délai, une
 * réponse sans code (le client rend alors un code vide) laissent l'écriture incertaine — retirer le fichier risquerait une
 * ligne qui ne désigne plus rien, et un orphelin vaut mieux.
 */
export function refusRenduParLaBase(erreur: unknown): boolean {
  if (erreur === null || typeof erreur !== 'object') return false
  const code = (erreur as { code?: unknown }).code
  return typeof code === 'string' && code.trim() !== ''
}

/**
 * Les noms que la réponse d'un retrait rend : le stockage supprime en nommant les objets qu'il a supprimés, sous leur nom
 * entier. Nul quand la réponse n'est pas une liste : rien ne s'y lit retiré.
 */
export function nomsRendusRetires(donnees: unknown): string[] | null {
  if (!Array.isArray(donnees)) return null
  return donnees
    .map((o) => (o !== null && typeof o === 'object' ? (o as { name?: unknown }).name : undefined))
    .filter((n): n is string => typeof n === 'string')
}

/**
 * Les chemins demandés que la réponse NOMME retirés — jamais un succès supposé : un objet que le stockage ne retire pas (sa
 * policy, ou déjà absent) n'est pas rendu, sans erreur ; une erreur ou une réponse illisible (`rendus` nul) n'en nomme aucun.
 */
export function cheminsRetires(demandes: readonly string[], rendus: readonly string[] | null): string[] {
  if (rendus === null) return []
  return demandes.filter((c) => rendus.includes(c))
}
// ── FIN COPIE retraitDuDepot ─────────────────────────────────────────────────────────────────────────────────────────
