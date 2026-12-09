import type { StatutPourLaNatureTaxable } from './franchiseDesRecettesTaxables'
import { messageErreur } from './messageErreur'
import { STATUTS_TVA } from './statutTva'
import { supabase } from './supabase'
import type { StatutTva } from './types'

// LE STATUT DE TVA D'UN DOSSIER, POUR OFFRIR LA NATURE « TAXABLE » D'UNE CATÉGORIE DE RECETTE (TVACMP-Q1 (A), la préparée 43 ;
// lib/franchiseDesRecettesTaxables.ts). L'écran des natures (pages/dossier/NaturesDeRecette.tsx) le lit lui-même, à son montage et à
// chaque relecture, le drapeau `NATURE_TAXABLE_PREVUE` levé seulement : le statut se change dans l'onglet TVA, et une valeur reçue
// d'un autre écran pourrait dater. Une ligne, par sa clé : `maybeSingle`, l'erreur lue ; un dossier qui ne revient pas, un autre
// dossier ou un statut que l'application ne connaît pas rendent le motif, du côté fermé — « taxable » ne s'offre pas. Ne rejette jamais.

function estUnStatut(v: unknown): v is StatutTva {
  return STATUTS_TVA.some((s) => s.statut === v)
}

/** Le statut de TVA du dossier, ou le motif d'une lecture ratée ; ne rejette jamais. */
export async function lireLeStatutPourLaNatureTaxable(dossierId: string): Promise<StatutPourLaNatureTaxable> {
  try {
    const { data, error } = await supabase.from('dossiers').select('id, statut_tva').eq('id', dossierId).maybeSingle()
    if (error) return { etat: 'illisible', motif: messageErreur(error, 'la lecture a échoué') }
    if (data === null) return { etat: 'illisible', motif: 'le dossier n’est pas rendu' }
    const r = data as Record<string, unknown>
    if (r.id !== dossierId) return { etat: 'illisible', motif: 'la lecture est celle d’un autre dossier' }
    const statut = r.statut_tva
    if (statut !== null && !estUnStatut(statut)) return { etat: 'illisible', motif: 'un statut de TVA que l’application ne connaît pas' }
    return { etat: 'lu', statut }
  } catch (e) {
    return { etat: 'illisible', motif: messageErreur(e, 'la lecture a échoué') }
  }
}
