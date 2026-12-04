import { chiffreDAffairesDesSources } from './hausseDuChiffreDAffaires'
import { lireLesSourcesDuChiffreDAffaires } from './hausseDuChiffreDAffairesLecture'
import { lireLesParametresDesCotisations } from './parametresDesCotisationsLecture'
import { debutLu, type SourcesDeLaFranchise } from './seuilsDeLaFranchise'
import type { ModeComptable } from './types'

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
  const [lues, parametres] = await Promise.all([
    lireLesSourcesDuChiffreDAffaires(dossierId), lireLesParametresDesCotisations(dossierId),
  ])
  if (lues.etat === 'incomplete') return { etat: 'illisible', dossierId, motif: lues.motif }
  const chiffre = chiffreDAffairesDesSources(lues.sources, assujettiTva, mode)
  if (!chiffre.ok) return { etat: 'illisible', dossierId, motif: chiffre.motif }
  return { etat: 'lues', dossierId, chiffreDAffaires: chiffre.chiffreDAffaires, debutActivite: debutLu(dossierId, parametres) }
}
