import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { importsDesComptes, type ImportsDeLaSection } from './sectionAssuranceMaladie'
import { regleDeSante, TIERS_DES_PIECES_COMME_HIER, type TiersDesPiecesEnSante } from './tiersDesPiecesEnSante'

// CE QU'ON LIT POUR DIRE QU'UN DOSSIER EST DE SANTÉ (PATIENT-PACK-Q1 et PATIENT-CAT-Q1, préparés le 24/12/2026 derrière leurs
// drapeaux baissés) : le code NAF du dossier et les imports de l'assurance maladie (les paiements et le facturé), comptés sans
// une ligne (`head`), comme l'assistant les compte. Aucune de ces lectures ne lève : un compte refusé laisse les imports
// « inconnus », un dossier illisible son code « pas lu », et la règle de la section les tient pour un dossier de santé (le côté
// fermé, `dossierDeSanteAuModele`). Un appelant ne lit rien tant que son drapeau est baissé.

/** Les imports de l'assurance maladie du dossier, d'après leurs deux comptes (`importsDesComptes`) ; `inconnu` sur une erreur. */
export async function importsDeLaSante(dossierId: string): Promise<ImportsDeLaSection> {
  try {
    const comptes = await Promise.all([
      supabase.from('imports_assurance_maladie').select('id', { count: 'exact', head: true }).eq('dossier_id', dossierId),
      supabase.from('imports_factures_assurance_maladie').select('id', { count: 'exact', head: true }).eq('dossier_id', dossierId),
    ])
    return importsDesComptes(comptes)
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
    importsDeLaSante(dossierId),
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
  useEffect(() => {
    if (!actif) return
    let annule = false
    void importsDeLaSante(dossierId).then((imports) => {
      if (!annule) setLu({ pour: dossierId, imports })
    })
    return () => { annule = true }
  }, [dossierId, actif])
  if (!actif) return TIERS_DES_PIECES_COMME_HIER
  return regleDeSante(codeNaf, lu !== null && lu.pour === dossierId ? lu.imports : 'inconnu')
}
