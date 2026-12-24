import { useEffect, useState } from 'react'
import { useDerniereLecture } from './derniereLecture'
import { supabase } from './supabase'
import { importsDesComptes, type ImportsDeLaSection } from './sectionAssuranceMaladie'
import { regleDeSante, TIERS_DES_PIECES_COMME_HIER, type TiersDesPiecesEnSante } from './tiersDesPiecesEnSante'

// CE QU'ON LIT POUR DIRE QU'UN DOSSIER EST DE SANTÉ (PATIENT-PACK-Q1 et PATIENT-CAT-Q1, préparés le 24/12/2026 derrière leurs
// drapeaux baissés) : le code NAF du dossier et les imports de l'assurance maladie (les paiements et le facturé), comptés sans
// une ligne (`head`), comme l'assistant les compte. Aucune de ces lectures ne lève : un compte refusé laisse les imports
// « inconnus », un dossier illisible son code « pas lu », et la règle de la section les tient pour un dossier de santé (le côté
// fermé, `dossierDeSanteAuModele`). Un appelant ne lit rien tant que son drapeau est baissé.
//
// UNE SEULE LECTURE DES IMPORTS (25/12/2026) : `compterLesImportsDuDossier` est le seul compte des imports de l'application ; les
// deux crochets — `useRegleDeSante` ici (l'onglet Justificatifs) et `useRegleDuTiersDesPieces` (lib/regleDuTiersDesPiecesLecture.ts,
// les onglets qui composent ou exportent les écritures) — l'appellent, et aucun écran ne monte les deux. Pas de cache partagé.

/** Les imports de l'assurance maladie du dossier, d'après leurs deux comptes d'en-tête (`importsDesComptes`) ; `inconnu` sur toute
 *  erreur, lue ou levée. Ne rejette jamais. */
export async function compterLesImportsDuDossier(dossierId: string): Promise<ImportsDeLaSection> {
  try {
    const comptes = await Promise.all([
      supabase.from('imports_assurance_maladie').select('id', { count: 'exact', head: true }).eq('dossier_id', dossierId),
      supabase.from('imports_factures_assurance_maladie').select('id', { count: 'exact', head: true }).eq('dossier_id', dossierId),
    ])
    return importsDesComptes(comptes.map((c) => ({ count: c.count, error: c.error })))
  } catch {
    return 'inconnu'
  }
}

/** Le code NAF du dossier (`undefined` s'il ne se lit pas, `null` s'il n'en a pas) et ses imports. */
export async function lireLaSanteDuDossier(dossierId: string): Promise<{ codeNaf: string | null | undefined; imports: ImportsDeLaSection }> {
  const [codeNaf, imports] = await Promise.all([
    (async () => {
      try {
        const { data, error } = await supabase.from('dossiers').select('code_naf').eq('id', dossierId).maybeSingle()
        if (error || !data) return undefined
        return (data as { code_naf: string | null }).code_naf
      } catch {
        return undefined
      }
    })(),
    compterLesImportsDuDossier(dossierId),
  ])
  return { codeNaf, imports }
}

/**
 * La règle de santé d'un dossier pour un écran qui connaît déjà son code NAF (`undefined` : pas encore lu). `actif` faux — le
 * drapeau de l'appelant baissé — : la règle d'hier, sans une lecture. Actif, les imports se comptent une fois par dossier ; tant
 * qu'ils ne sont pas revenus, ils sont « inconnus » (le côté fermé), et une réponse d'un autre dossier ne se pose pas.
 */
export function useRegleDeSante(dossierId: string, codeNaf: string | null | undefined, actif: boolean): TiersDesPiecesEnSante {
  const [lu, setLu] = useState<{ pour: string; imports: ImportsDeLaSection } | null>(null)
  const commencer = useDerniereLecture()
  useEffect(() => {
    if (!actif) return
    const courante = commencer()
    void compterLesImportsDuDossier(dossierId).then((imports) => {
      if (courante()) setLu({ pour: dossierId, imports })
    })
  }, [dossierId, actif, commencer])
  if (!actif) return TIERS_DES_PIECES_COMME_HIER
  return regleDeSante(codeNaf, lu !== null && lu.pour === dossierId ? lu.imports : 'inconnu')
}
