import { useEffect, useMemo, useState } from 'react'
import { importsDesComptes, type ImportsDeLaSection } from './sectionAssuranceMaladie'
import { supabase } from './supabase'
import { regleDuTiersLue, TIERS_TU_DES_PIECES_AUTRES_EN_SANTE_PREVU, type RegleDuTiersLue } from './tiersDesPiecesEnSante'

// LA RÈGLE DU TIERS DES PIÈCES EN SANTÉ, LUE PAR UN ÉCRAN QUI COMPOSE OU EXPORTE LES ÉCRITURES D'UNE PIÈCE (PATIENT-FEC-Q1 ; la
// règle : lib/tiersDesPiecesEnSante.ts). Le code NAF vient de la page (la ligne du dossier qu'elle a lue, comme la section des
// paiements de l'assurance maladie le reçoit) ; les imports se COMPTENT comme l'assistant les compte (`importsDesComptes` : les
// paiements et le facturé, une ligne d'en-tête chacun, `count` seul), la règle même de `dossierDeSanteAuModele`.
//
// LE DRAPEAU BAISSÉ, RIEN NE SE LIT : la règle d'hier, connue d'emblée (tiersDesPiecesEnSanteLecture.test.ts le vérifie, aucune
// requête ne part). Levé : jusqu'au retour des comptes, la règle n'est pas lue (`nonLue`), et l'écran ne compose rien ; un compte
// refusé ou en échec rend `inconnu`, le côté fermé. La lecture se garde avec le dossier lu (`annule` : une réponse arrivée pour un
// autre dossier ne s'écrit pas). Elle ne rejette jamais.

const TABLES_DES_IMPORTS = ['imports_assurance_maladie', 'imports_factures_assurance_maladie'] as const

/** Ce que les comptes des deux tables d'imports disent du dossier ; `inconnu` sur toute erreur. Ne rejette jamais. */
export async function compterLesImportsDuDossier(dossierId: string): Promise<ImportsDeLaSection> {
  try {
    const comptes = await Promise.all(TABLES_DES_IMPORTS.map((table) =>
      supabase.from(table).select('id', { count: 'exact', head: true }).eq('dossier_id', dossierId)))
    return importsDesComptes(comptes.map((c) => ({ count: c.count, error: c.error })))
  } catch {
    return 'inconnu'
  }
}

/**
 * La règle de l'écran : `codeNaf` tel que la page l'a lu (`undefined` pas encore lu), `importsDeLEcran` ce que l'écran sait déjà
 * de ses imports (`null` s'il n'en lit pas), sans défaut. Le drapeau baissé : la règle d'hier, sans rien lire.
 */
export function useRegleDuTiersDesPieces(
  dossierId: string, codeNaf: string | null | undefined, importsDeLEcran: ImportsDeLaSection | null,
): RegleDuTiersLue {
  const [lus, setLus] = useState<{ dossierId: string; imports: ImportsDeLaSection } | null>(null)
  useEffect(() => {
    if (!TIERS_TU_DES_PIECES_AUTRES_EN_SANTE_PREVU) return
    let annule = false
    void compterLesImportsDuDossier(dossierId).then((imports) => { if (!annule) setLus({ dossierId, imports }) })
    return () => { annule = true }
  }, [dossierId])
  const comptes = lus !== null && lus.dossierId === dossierId ? lus.imports : null
  // Le même objet tant que rien ne change : les calculs de l'écran qui en dépendent ne se refont pas à chaque rendu.
  return useMemo(() => regleDuTiersLue(codeNaf, comptes, importsDeLEcran), [codeNaf, comptes, importsDeLEcran])
}
