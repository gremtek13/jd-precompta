import { useModulesOuverts } from '../context/ModulesOuverts'
import { avisDuModule, type CadreDuModule } from '../lib/moduleFerme'
import type { ModuleOptionnel } from '../lib/modulesDuCabinet'
import { typo } from '../lib/typographie'

// L'AVIS D'UN ONGLET OU D'UNE SECTION FERMÉS PAR LEUR MODULE (NEUF-Q2 (A), 02/12/2026) : le seul composant qui le dit, à la
// place de ce qui ne se monte pas, sur l'état que la coque ou le dossier ont déjà lu (aucune lecture ici). Les mots et la règle :
// lib/moduleFerme.ts. Fermé, une phrase discrète ; illisible, la phrase de l'erreur ; en lecture ou le module ouvert, rien.
export default function AvisDuModuleFerme({ quoi, module, cadre }: { quoi: string; module: ModuleOptionnel; cadre: CadreDuModule }) {
  const avis = avisDuModule(useModulesOuverts(), quoi, module, cadre)
  if (avis === null) return null
  return <p className={avis.genre === 'ferme' ? 'muted' : 'error-text'} role="status" data-module-ferme={module}>{typo(avis.phrase)}</p>
}
