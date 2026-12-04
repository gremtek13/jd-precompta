import { formatDate } from '../lib/format'

// Rappel permanent affiché sur chaque écran du brouillon comptable (Palier 5) — non négociable,
// voir la règle posée dès la conception de cette brique : jamais présenté comme une comptabilité
// tenue, toujours à valider par un expert-comptable inscrit.
// Seule exception (DEMOBR-Q1 (A), 04/12/2026) : un exercice VALIDÉ n'est plus un brouillon, et l'écran qui en affiche un
// seul passe `valideLe`, la date que la base a gardée (jamais calculée ici) ; le bandeau reste sur tout exercice non
// validé, sur « toutes les années » et tant que la date n'est pas lue.
export default function BrouillonBanner({ valideLe = null }: { valideLe?: string | null }) {
  if (valideLe !== null) {
    return <p className="muted" style={{ marginTop: 0, marginBottom: 16 }}>Exercice validé le {formatDate(valideLe)}</p>
  }
  return (
    <div className="brouillon-banner">
      <strong>Brouillon</strong> — ces propositions ne remplacent jamais la tenue de comptabilité et doivent être
      vérifiées et validées par un expert-comptable inscrit avant tout usage fiscal ou légal.
    </div>
  )
}
