import { accorder, formeDuGroupe } from './pluriel'
import type { EcheanceProposee } from './previsionnelles'

// LES ÉCHÉANCES PROPOSÉES PAR UN AVIS, UNE CASE PAR LIGNE (25/12/2026). La lecture d'un avis de cotisations (`extract-piece`)
// rend des échéances PROPOSÉES ; celle d'un avis de la CARPIMKO prend toute suite « jour MOIS année montant EUROS » du texte,
// et une ligne de TOTAL ou une DATE LIMITE peut s'y glisser. Le cabinet n'avait que « tout créer » ou « tout ignorer » : il
// choisit désormais ligne par ligne. Toutes sont cochées d'emblée (le comportement d'hier reste le défaut), sauf une seule
// aide, qui ne refuse rien : la ligne dont le montant égale, au centime, la SOMME des autres lignes du même avis est
// peut-être le total de l'avis — décochée d'emblée, et dite. Rien d'autre n'est deviné.
//
// Une ligne décochée ne part dans AUCUN effet de la création : ni créée, ni confirmant une prévisionnelle du même jour, ni
// remplaçant une prévisionnelle du même mois (`remplacementsDesPrevisionnelles` se calcule sur les seules lignes retenues,
// que `lignesRetenues` rend sous les MÊMES objets, pour que l'écran retrouve chaque ligne par son identité).
//
// UNE LIGNE DATÉE D'UN EXERCICE VALIDÉ NE SE COCHE PAS (25/12/2026) : elle restait cochable et comptait dans le total et dans
// « Créer N échéances », alors que la création l'écarte (une échéance ne s'ajoute plus à un exercice figé). Elle naît
// décochée, ne se coche plus, dit sa raison avant le clic, et `lignesRetenues` l'écarte même cochée : ni créée, ni comptée,
// ni confirmant, ni remplaçant. Le jugement de la date est un paramètre OBLIGATOIRE (la phrase de la base, sinon nul :
// `dateFigee` de lib/validationExercice.ts sur les exercices validés du dossier), jamais supposé.

/** Ce qui dit qu'une date est figée par une validation : la phrase de la base (« L'exercice 2025 est validé »), sinon nul. */
export type JugementDeLaDate = (date: string) => string | null

const enCentimes = (n: number) => Math.round(n * 100)

/** Les indices des lignes dont le montant égale, au centime, la somme des AUTRES lignes proposées (au moins deux autres :
 *  avec une seule autre, deux échéances égales se prendraient l'une l'autre pour un total). Un montant nul n'en est pas un. */
export function peutEtreLeTotal(proposees: readonly EcheanceProposee[]): ReadonlySet<number> {
  const indices = new Set<number>()
  if (proposees.length < 3) return indices
  const centimes = proposees.map((e) => enCentimes(e.montant))
  const somme = centimes.reduce((s, c) => s + c, 0)
  centimes.forEach((c, i) => {
    if (c !== 0 && c === somme - c) indices.add(i)
  })
  return indices
}

/** La sélection de départ : tout coché, sauf la ligne qui est peut-être le total de l'avis et celle d'un exercice figé. */
export function selectionInitiale(proposees: readonly EcheanceProposee[], figee: JugementDeLaDate): boolean[] {
  const totaux = peutEtreLeTotal(proposees)
  return proposees.map((e, i) => !totaux.has(i) && figee(e.date) === null)
}

/** Les lignes cochées et d'un exercice ouvert, sous leurs objets d'origine et dans leur ordre. Une case absente (sélection plus
 *  courte) vaut décochée ; une ligne figée ne part jamais, même cochée. */
export function lignesRetenues<T extends EcheanceProposee>(
  proposees: readonly T[], cochees: readonly boolean[], figee: JugementDeLaDate,
): T[] {
  return proposees.filter((e, i) => cochees[i] === true && figee(e.date) === null)
}

/** La raison d'une ligne qui ne se coche pas, dite sur elle avant le clic ; nulle pour une ligne d'un exercice ouvert. */
export function raisonDeLaLigneFigee(date: string, figee: JugementDeLaDate): string | null {
  const raison = figee(date)
  return raison === null ? null : `${raison} : cette échéance ne se crée plus.`
}

/** Le nombre de lignes proposées datées d'un exercice figé. */
export function lignesFigees(proposees: readonly EcheanceProposee[], figee: JugementDeLaDate): number {
  return proposees.filter((e) => figee(e.date) !== null).length
}

/** La sélection, une case basculée. */
export function basculer(cochees: readonly boolean[], indice: number): boolean[] {
  return cochees.map((c, i) => (i === indice ? !c : c))
}

/** Le total des lignes retenues, compté en centimes entiers. */
export function totalDesRetenues(retenues: readonly EcheanceProposee[]): number {
  return retenues.reduce((s, e) => s + enCentimes(e.montant), 0) / 100
}

/** Ce que dit le bouton : ce qui part. */
export function libelleDeLaCreation(n: number): string {
  return n === 0 ? 'Aucune échéance à créer' : `Créer ${accorder(n, 'échéance')}`
}

export const MENTION_DU_TOTAL = 'Peut-être le total de l’avis'

/** Ce que dit la carte quand une ligne (ou plusieurs) est peut-être le total de l'avis. */
export function avisDuTotalDecoche(n: number): string {
  return formeDuGroupe(n, '[Une ligne dont le montant égale|Des lignes dont le montant égale] la somme des autres lignes de l’avis '
    + '[est décochée|sont décochées] d’emblée : c’est peut-être le total de l’avis, pas une échéance. '
    + 'Cochez-[la|les] si [c’en est une|ce sont des échéances].')
}

export const LIGNE_NON_RETENUE = 'Non retenue : ni créée, ni confirmée, ni utilisée pour remplacer une prévisionnelle'
