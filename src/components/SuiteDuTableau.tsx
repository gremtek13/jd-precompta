import type { TranchesDuTableau } from '../lib/useTranchesDuTableau'
import { LIGNES_PAR_TRANCHE } from '../lib/useTranchesDuTableau'
import { accorder, accorderLeGroupe } from '../lib/pluriel'

// Sous un tableau rendu par tranches (lib/useTranchesDuTableau.ts) : la sentinelle qui rend la suite quand le bas approche, et
// le bouton qui la rend d'un clic — au clavier, ou sans `IntersectionObserver`. Rien quand tout est rendu ; avant
// une impression, tout le tableau se rend.
export default function SuiteDuTableau({ restantes, afficherLaSuite, sentinelle }: Pick<TranchesDuTableau<unknown>, 'restantes' | 'afficherLaSuite' | 'sentinelle'>) {
  if (restantes <= 0) return null
  const suivantes = Math.min(LIGNES_PAR_TRANCHE, restantes)
  return (
    <div className="suite-du-tableau" ref={sentinelle}>
      <button type="button" className="btn btn-outline btn-sm" onClick={afficherLaSuite}>
        Afficher {accorder(suivantes, 'ligne')} de plus ({accorderLeGroupe(restantes, 'pas encore affichée[s]')})
      </button>
    </div>
  )
}
