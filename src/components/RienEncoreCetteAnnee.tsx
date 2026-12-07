import { libelleDuRetour, phraseDuRienEncore } from '../lib/rienEncoreCetteAnnee'

/**
 * La phrase et le bouton de CLI6-Q1 (B) : l'année en cours gardée, son vide dit, un geste vers l'année d'avant.
 * `vers` est l'année que rend `anneeVersLaquelleRevenir` ; l'appelant ne monte ce composant que quand elle n'est pas nulle.
 */
export function RienEncoreCetteAnnee({ annee, vers, aller, desactive }: {
  annee: number
  vers: number
  aller: (annee: number) => void
  desactive: boolean
}) {
  return (
    <p className="muted" data-testid="rien-encore" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
      <span>{phraseDuRienEncore(annee)}</span>
      <button type="button" className="btn btn-outline btn-sm" disabled={desactive} onClick={() => aller(vers)}>
        {libelleDuRetour(vers)}
      </button>
    </p>
  )
}
