import { Component, type ReactNode } from 'react'
import { estUnMorceauPerime, PHRASE_DU_MORCEAU_PERIME } from '../lib/morceauPerime'

// La limite d'erreur des écrans chargés à leur première visite (App.tsx, `lazy`) : sur un morceau périmé seulement, elle dit que
// l'application a été mise à jour et offre « Recharger » — jamais un rechargement de soi-même. Toute autre erreur se relance telle
// quelle, vers la limite d'au-dessus : elle n'est jamais avalée ici.
// Une erreur levée par le rendu d'une limite elle-même remonte à la limite d'au-dessus : c'est ainsi qu'une autre erreur se relance.
// La limite reste MONTÉE d'un écran à l'autre (une clé par adresse remonterait DossierDetail à chaque onglet, l'onglet étant dans le
// chemin : l'exercice choisi perdu, les lectures rejouées) ; c'est l'adresse reçue qui, en changeant, efface l'avis.
type Props = { children: ReactNode, adresse?: string }
type Etat = { erreur: { valeur: unknown } | null, adresse: string | undefined }

export default class LimiteDuChargement extends Component<Props, Etat> {
  state: Etat = { erreur: null, adresse: this.props.adresse }

  static getDerivedStateFromError(erreur: unknown): Partial<Etat> {
    return { erreur: { valeur: erreur } }
  }

  static getDerivedStateFromProps(props: Props, etat: Etat): Partial<Etat> | null {
    return props.adresse === etat.adresse ? null : { erreur: null, adresse: props.adresse }
  }

  render() {
    if (this.state.erreur === null) return this.props.children
    if (!estUnMorceauPerime(this.state.erreur.valeur)) throw this.state.erreur.valeur
    return (
      <div role="alert">
        <p>{PHRASE_DU_MORCEAU_PERIME}</p>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => window.location.reload()}>Recharger</button>
      </div>
    )
  }
}
