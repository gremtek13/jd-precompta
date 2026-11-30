import { useEffect, useState } from 'react'
import { unImportDuFactureLu } from './factureAssuranceMaladieLecture'

// L'EXISTENCE D'UN IMPORT DU FACTURÉ, TENUE PAR UN ÉCRAN (PURGE-Q1 (A), 30/11/2026, sur la recommandation : le cabinet a demandé
// d'avancer en autonomie). La purge des empreintes des lots (`pages/dossier/PurgesDeMinimisation.tsx`) se montre là où la
// section de l'assurance maladie se montre (lib/sectionAssuranceMaladie.ts) ET dès qu'un import du facturé du dossier est lu,
// quel que soit le code NAF : une règle d'affichage ne cache jamais des empreintes déjà en base, et elles ne naissent que de
// l'import d'un bordereau.
//
// Une seule lecture, d'UNE ligne (`unImportDuFactureLu`, qui ne rejette jamais) : elle prouve qu'un import existe, jamais qu'il
// n'y en a pas — une lecture refusée, partielle sans ligne, rompue ou pas encore revenue rend FAUX, le côté fermé, comme
// `importsDeLaLecture` pour les paiements. Gardée avec le dossier lu : une réponse arrivée après un changement de dossier ne
// s'écrit pas, et le dossier suivant repart de « pas lu ».

/**
 * Vrai seulement quand un import du facturé du dossier demandé a été LU. `actif` faux (le module fermé, par exemple) : rien
 * ne se lit, et la réponse reste fausse.
 */
export function useUnImportDuFacture(dossierId: string, actif: boolean): boolean {
  const [lu, setLu] = useState<{ dossierId: string; vu: boolean } | null>(null)
  useEffect(() => {
    if (!actif) return
    let annule = false
    void unImportDuFactureLu(dossierId).then((vu) => {
      if (!annule) setLu({ dossierId, vu })
    })
    return () => { annule = true }
  }, [dossierId, actif])
  return actif && lu !== null && lu.dossierId === dossierId && lu.vu
}
