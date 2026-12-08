import type { FranchiseParNatureLue } from './franchiseParNature'
import { lireLesNaturesDeLaFranchise } from './naturesDeRecetteLecture'
import { lireLesRecettesDeLaFranchise } from './seuilsDeLaFranchiseLecture'

// LA LECTURE DU POINT DE LA FRANCHISE EN BASE PAR NATURE DE RECETTE (TVA4-Q1 (A), TVA3-Q1 (A) ; lib/franchiseParNature.ts), que la
// Vue d'ensemble fait à la place de `lireLesSourcesDeLaFranchise` quand le drapeau `NATURES_ET_SEUILS_PROPRES_PREVUS` est levé :
// les recettes avant leur réduction (les mêmes lectures que le point d'hier, lib/seuilsDeLaFranchiseLecture.ts) et la case et les
// natures du dossier (lib/naturesDeRecetteLecture.ts), pour un même dossier. Ne rejette jamais : chaque moitié rend son motif, et
// le jugement se tait sur l'une ou l'autre lue en partie.
export async function lireLaFranchiseParNature(dossierId: string, assujettiTva: boolean): Promise<FranchiseParNatureLue> {
  const [recettes, natures] = await Promise.all([
    lireLesRecettesDeLaFranchise(dossierId, assujettiTva), lireLesNaturesDeLaFranchise(dossierId),
  ])
  return { etat: 'par_nature', dossierId, recettes, natures }
}
