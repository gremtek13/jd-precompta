import { valeurSaisie } from './amortissements'
import type { Immobilisation } from './types'

// UN BIEN REPRIS PEUT-ÊTRE INSCRIT DEUX FOIS (12/12/2026). Un bien repris s'inscrit sans pièce (IMMO-Q2) : rien n'oppose en base un
// second bien au premier — la contrainte unique porte sur la pièce —, et ses dotations compteraient deux fois en case CH. Avant le
// clic, l'écran dit qu'un bien de même libellé (comparé sans casse ni blancs de bord), de même valeur (au centime) et de même date
// d'acquisition est déjà au registre. Une attention, jamais un refus : deux biens identiques peuvent exister (deux fauteuils achetés
// le même jour). Le registre se passe lu EN ENTIER, sinon nul : sur une lecture partielle, rien ne se dit (et l'écran suspend déjà
// l'inscription). Une saisie dont la valeur ou la date ne se lit pas ne se compare à rien : son refus se dit ailleurs.

export interface SaisieDUnBienRepris {
  libelle: string
  /** En texte, comme le formulaire la donne (la virgule vaut le point, `valeurSaisie`). */
  valeur: string
  dateAcquisition: string
}

type BienDuRegistre = Pick<Immobilisation, 'libelle' | 'valeur' | 'date_acquisition'>

const libelleCompare = (libelle: string) => libelle.trim().toLocaleLowerCase('fr-FR')

/** Les biens du registre de même libellé, valeur et date d'acquisition que la saisie ; vide si le registre est nul. */
export function biensDeMemeSaisie<B extends BienDuRegistre>(saisie: SaisieDUnBienRepris, registre: readonly B[] | null): B[] {
  if (registre === null) return []
  const libelle = libelleCompare(saisie.libelle)
  const valeur = valeurSaisie(saisie.valeur)
  if (!libelle || !Number.isFinite(valeur) || !/^\d{4}-\d{2}-\d{2}$/.test(saisie.dateAcquisition)) return []
  const centimes = Math.round(valeur * 100)
  return registre.filter((b) =>
    libelleCompare(b.libelle) === libelle && Math.round(b.valeur * 100) === centimes && b.date_acquisition === saisie.dateAcquisition)
}

/** La phrase de l'attention, ou nulle. */
export function avisDuBienReprisEnDouble(saisie: SaisieDUnBienRepris, registre: readonly BienDuRegistre[] | null): string | null {
  if (biensDeMemeSaisie(saisie, registre).length === 0) return null
  return 'Un bien de même libellé, de même valeur et de même date d’acquisition est déjà au registre : vérifiez qu’il ne s’agit pas '
    + 'du même bien. Inscrit deux fois, ses dotations compteraient deux fois en case CH. L’inscription reste possible.'
}
