import { ajouterMois, aujourdHuiAParis } from './format'

export interface Emprunt {
  id: string
  dossier_id: string
  nom: string
  organisme_preteur: string | null
  capital_initial: number
  taux_annuel: number
  date_debut: string
  duree_mois: number
  created_at: string
  // Tenue par la base à chaque mise à jour (VERS-Q1 (A), migration `version_tenue_par_la_base`, en production depuis le
  // 30/11/2026, 271) : la version qu'une modification retient (lib/versionTenueParLaBase.ts).
  updated_at: string
}

export interface LigneEcheancier {
  numero: number
  date: string
  mensualite: number
  interets: number
  capitalRembourse: number
  capitalRestant: number
}

// Amortissement à mensualité constante — la formule la plus répandue pour un prêt professionnel
// classique (contrairement à un in fine, où seuls les intérêts sont versés jusqu'au dernier mois :
// pas géré ici, à ajouter séparément si un cabinet en a besoin plutôt que de complexifier ce calcul).
export function calculerMensualite(capitalInitial: number, tauxAnnuel: number, dureeMois: number): number {
  const tauxMensuel = tauxAnnuel / 100 / 12
  if (tauxMensuel === 0) return capitalInitial / dureeMois
  return (capitalInitial * tauxMensuel) / (1 - Math.pow(1 + tauxMensuel, -dureeMois))
}

// Échéancier complet, recalculé à la demande plutôt que stocké ligne à ligne (voir migration) — un
// prêt à mensualité constante est entièrement déterminé par ses 4 paramètres, aucune raison de
// persister ce qui s'en déduit mécaniquement. Le dernier mois absorbe l'écart d'arrondi accumulé,
// pour que le capital restant dû final tombe exactement à zéro plutôt que quelques centimes à côté.
export function genererEcheancier(emprunt: Pick<Emprunt, 'capital_initial' | 'taux_annuel' | 'duree_mois' | 'date_debut'>): LigneEcheancier[] {
  const tauxMensuel = emprunt.taux_annuel / 100 / 12
  const mensualite = Math.round(calculerMensualite(emprunt.capital_initial, emprunt.taux_annuel, emprunt.duree_mois) * 100) / 100
  let capitalRestant = emprunt.capital_initial
  const lignes: LigneEcheancier[] = []

  for (let i = 1; i <= emprunt.duree_mois; i++) {
    const interets = Math.round(capitalRestant * tauxMensuel * 100) / 100
    let capitalRembourse = Math.round((mensualite - interets) * 100) / 100
    if (i === emprunt.duree_mois) capitalRembourse = capitalRestant
    capitalRestant = Math.max(Math.round((capitalRestant - capitalRembourse) * 100) / 100, 0)
    lignes.push({ numero: i, date: ajouterMois(emprunt.date_debut, i), mensualite, interets, capitalRembourse, capitalRestant })
  }
  return lignes
}

// Capital restant dû à une date donnée (par défaut aujourd'hui) — sert à afficher un état actuel sans
// dérouler tout l'échéancier à l'écran. Avant le début du prêt : le capital initial en entier. Après
// le terme : zéro.
//
// « Aujourd'hui » au jour de PARIS (`aujourdHuiAParis`), jamais `toISOString()` qui rend la date UTC :
// à 00 h 30 le 1er janvier à Paris, celle-ci vaut encore le 31 décembre ; ni le jour de l'appareil, qui
// ferait dire à un cabinet en déplacement un capital différent de celui de son bureau (12/12/2026). Les tests passaient tous une
// date explicite, si bien que ce défaut par défaut n'a jamais été exercé.
export function capitalRestantDu(emprunt: Emprunt, dateReference: string = aujourdHuiAParis()): number {
  if (dateReference < emprunt.date_debut) return emprunt.capital_initial
  const echeancier = genererEcheancier(emprunt)
  const passees = echeancier.filter((l) => l.date <= dateReference)
  return passees.length > 0 ? passees[passees.length - 1].capitalRestant : emprunt.capital_initial
}

// Un prêt est "actif" à une date donnée s'il reste du capital à rembourser à ce moment — sert à
// exclure les emprunts déjà soldés des totaux (mensualités actuelles, endettement en cours).
export function empruntActif(emprunt: Emprunt, dateReference: string = aujourdHuiAParis()): boolean {
  return dateReference >= emprunt.date_debut && capitalRestantDu(emprunt, dateReference) > 0
}
