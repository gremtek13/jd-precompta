import { lireLesSourcesDuChiffreDAffaires } from './hausseDuChiffreDAffairesLecture'
import { lireTout } from './lectureComplete'
import { lireLesParametresDesCotisations } from './parametresDesCotisationsLecture'
import { ASSOCIATIONS_ASSURANCE_MALADIE_PREVUES } from './rapprochementAssuranceMaladie'
import { debutLu, type SourcesDeLaFranchise } from './seuilsDeLaFranchise'
import {
  chiffresDeLaFranchise, mouvementsDesSoinsRembourses, type AssociationsDeLaFranchise,
} from './soinsRemboursesDeLaFranchise'
import { supabase } from './supabase'
import type { RecettesDeLaFranchise } from './franchiseParNature'
import type { ModeComptable } from './types'

// Les associations des paiements de l'assurance maladie aux mouvements du relevé (NOE5), lues en entier : les mouvements
// qu'elles désignent sont des soins remboursés, retirés du cumul (TVA-186, en partie ; lib/soinsRemboursesDeLaFranchise.ts).
// Ne rejette jamais ; le drapeau baissé (son état d'avant), aucune.
async function lireLesAssociations(dossierId: string): Promise<AssociationsDeLaFranchise> {
  if (!ASSOCIATIONS_ASSURANCE_MALADIE_PREVUES) return { complete: true, lignes: [] }
  try {
    const lues = await lireTout<{ id: string; dossier_id: string; ligne_bancaire_id: string }>((debut, fin) =>
      supabase.from('paiements_assurance_maladie_mouvements').select('id, dossier_id, ligne_bancaire_id', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin))
    return lues.complete
      ? { complete: true, lignes: lues.lignes }
      : { complete: false, motif: `les paiements associés de l’assurance maladie n’ont pas pu être lus en entier (${lues.motif ?? 'lecture partielle'})` }
  } catch {
    return { complete: false, motif: 'les paiements associés de l’assurance maladie n’ont pas pu être lus' }
  }
}

// LA LECTURE DES RECETTES QUE LA FRANCHISE EN BASE CONFRONTE À SES SEUILS (lib/seuilsDeLaFranchise.ts) : les entrées de l'onglet
// Estimation, lues en entier par la lecture de l'alerte du chiffre d'affaires (`lireLesSourcesDuChiffreDAffaires`) — une lecture
// que deux écrans comptent s'écrit une fois. La Vue d'ensemble ne l'appelle que pour un dossier en franchise. Ne rejette jamais :
// une lecture partielle, une caisse lue en partie rendent le motif, et le point se tait.
//
// Le début d'activité (TVA-187, art. 293 D, III) se lit avec elles, par la lecture de l'onglet Cotisations
// (`lireLesParametresDesCotisations`, qui ne rejette jamais) : illisible, il ne fait pas taire le point — sans lui, les seuils
// restent entiers, et un dépassement dit l'est aussi sous l'ajustement, qui ne fait que les abaisser ; la phrase le dit.
export async function lireLesSourcesDeLaFranchise(
  dossierId: string, assujettiTva: boolean, mode: ModeComptable,
): Promise<SourcesDeLaFranchise> {
  const recettes = await lireLesRecettesDeLaFranchise(dossierId, assujettiTva)
  if (recettes.etat === 'illisible') return recettes
  const chiffre = chiffresDeLaFranchise(recettes.sources, recettes.mouvementsDesSoins, assujettiTva, mode)
  if (!chiffre.ok) return { etat: 'illisible', dossierId, motif: chiffre.motif }
  return {
    etat: 'lues', dossierId, chiffreDAffaires: chiffre.chiffreDAffaires, soinsRembourses: chiffre.soinsRembourses,
    debutActivite: recettes.debutActivite,
  }
}

/**
 * Les recettes AVANT leur réduction en cumul : ce que `lireLesSourcesDeLaFranchise` lit, et ce que le jugement par nature de
 * recette (lib/franchiseParNature.ts, TVA4-Q1 (A)) partage par catégorie. Les mêmes lectures, dans le même ordre de leurs refus :
 * les sources lues en partie, puis les associations des soins. Ne rejette jamais.
 */
export async function lireLesRecettesDeLaFranchise(dossierId: string, assujettiTva: boolean): Promise<RecettesDeLaFranchise> {
  const [lues, parametres, associations] = await Promise.all([
    lireLesSourcesDuChiffreDAffaires(dossierId), lireLesParametresDesCotisations(dossierId), lireLesAssociations(dossierId),
  ])
  if (lues.etat === 'incomplete') return { etat: 'illisible', dossierId, motif: lues.motif }
  // Des associations lues en partie : le point se tait (un mouvement de soins non retiré pourrait faire dire un dépassement).
  const mouvements = mouvementsDesSoinsRembourses(dossierId, associations)
  if (!mouvements.ok) return { etat: 'illisible', dossierId, motif: mouvements.motif }
  return {
    etat: 'lues', dossierId, sources: lues.sources, mouvementsDesSoins: mouvements.mouvements, assujettiTva,
    debutActivite: debutLu(dossierId, parametres),
  }
}
