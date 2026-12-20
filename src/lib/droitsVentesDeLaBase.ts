// LES DROITS DE LA SOCIÉTÉ AFFICHÉE, TELS QUE LA BASE LES VOIT, À PART DE lib/espaceVentes.ts (19/12/2026). L'accueil du client
// (pages/ClientHome.tsx) les lit par la carte du solde (lib/banqueClientLecture.ts) et par ses ventes
// (lib/ventesDuClientLecture.ts) : l'importer de lib/espaceVentes.ts tirait dans ce premier écran tout ce module et ce qu'il
// importe. lib/espaceVentes.ts le réexporte sous le même nom : ses appelants, et les tests qui le forcent par `vi.mock` de ce
// module, restent valables (accueilSansModuleLourd.test.ts). Une feuille : aucun import.

// ── Les droits de la société affichée, tels que la BASE les voit ───────────────────────────────────────────────────────
// « Mes ventes » existe selon les droits qu'AuthContext a lus à la connexion ; l'application installée reste ouverte des
// jours, et une case retirée entre-temps ne se verrait qu'à la connexion suivante. L'écran relit donc les cases à la base
// (`droits_sur_le_dossier`, étape P1) avec la société, comme « Ma simulation » relit « Banque » (lib/couvertureReleve.ts) :
// sans « Banque », la fenêtre des encaissements ne lirait plus qu'un relevé que la RLS rend vide sans le dire.
export interface DroitsDeLaBase {
  ventes: boolean
  banque: boolean
}

/**
 * Les cases « Ventes » et « Banque » rendues par `droits_sur_le_dossier`. Seul `true` accorde ; un refus, ou une réponse
 * d'une autre forme, ne rend AUCUN droit, avec son motif : l'échec tombe du côté fermé.
 */
export function droitsVentesDeLaBase(
  reponse: { data: unknown; error: unknown },
  motifDuRefus: (erreur: unknown) => string,
): { droits: DroitsDeLaBase; motif: null } | { droits: null; motif: string } {
  if (reponse.error) return { droits: null, motif: motifDuRefus(reponse.error) }
  const d = reponse.data
  if (d === null || typeof d !== 'object' || Array.isArray(d)) return { droits: null, motif: 'droits illisibles' }
  const cases = d as Record<string, unknown>
  return { droits: { ventes: cases.ventes === true, banque: cases.banque === true }, motif: null }
}

/**
 * Les cases lues par l'écran : `lireLesDroitsVentes(supabase.rpc('droits_sur_le_dossier', { p_dossier_id }), …)`. La
 * requête est ATTENDUE (`await`) — un constructeur de requête n'est pas une promesse (CLAUDE.md, « La banque du client en
 * base ») — et une requête qui lève FERME, avec son motif, comme `lireLeDroitBanque` (lib/couvertureReleve.ts).
 */
export async function lireLesDroitsVentes(
  requete: PromiseLike<{ data: unknown; error: unknown }>,
  motifDuRefus: (erreur: unknown) => string,
): Promise<{ droits: DroitsDeLaBase; motif: null } | { droits: null; motif: string }> {
  try {
    return droitsVentesDeLaBase(await requete, motifDuRefus)
  } catch (erreur) {
    return droitsVentesDeLaBase({ data: null, error: erreur }, motifDuRefus)
  }
}
