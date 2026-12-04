import { chiffreDAffairesDesSources } from './hausseDuChiffreDAffaires'
import { lireLesSourcesDuChiffreDAffaires } from './hausseDuChiffreDAffairesLecture'
import type { SourcesDeLaFranchise } from './seuilsDeLaFranchise'
import type { ModeComptable } from './types'

// LA LECTURE DES RECETTES QUE LA FRANCHISE EN BASE CONFRONTE À SES SEUILS (lib/seuilsDeLaFranchise.ts) : les entrées de l'onglet
// Estimation, lues en entier par la lecture de l'alerte du chiffre d'affaires (`lireLesSourcesDuChiffreDAffaires`) — une lecture
// que deux écrans comptent s'écrit une fois. La Vue d'ensemble ne l'appelle que pour un dossier en franchise. Ne rejette jamais :
// une lecture partielle, une caisse lue en partie rendent le motif, et le point se tait.
export async function lireLesSourcesDeLaFranchise(
  dossierId: string, assujettiTva: boolean, mode: ModeComptable,
): Promise<SourcesDeLaFranchise> {
  const lues = await lireLesSourcesDuChiffreDAffaires(dossierId)
  if (lues.etat === 'incomplete') return { etat: 'illisible', dossierId, motif: lues.motif }
  const chiffre = chiffreDAffairesDesSources(lues.sources, assujettiTva, mode)
  if (!chiffre.ok) return { etat: 'illisible', dossierId, motif: chiffre.motif }
  return { etat: 'lues', dossierId, chiffreDAffaires: chiffre.chiffreDAffaires }
}
