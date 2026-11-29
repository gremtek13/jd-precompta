import type { StatutLigneBancaire } from './types'

// LE BOUTON D'UN POINT OUVRE BANQUE SUR LE FILTRE QU'IL DÉSIGNE (VUE-Q3 (A), réponse du cabinet du 29/11/2026). Depuis le
// 28/11/2026, le bouton d'un point de la Vue d'ensemble règle l'exercice ; Banque s'ouvrait pourtant toujours sur « Non
// rapprochés », et pour les recettes sans taux, les rapprochements de cotisation qui ne s'écrivent pas, les versements d'espèces
// rangés en recette ou les mouvements d'avant l'ouverture classés sur la caisse, seul le texte du point disait de changer de
// filtre. Le filtre se tire de CE texte (« Dans Banque, filtre « … » ») : le bouton fait ce que la phrase dit, et les deux ne
// divergent jamais. La demande se garde comme la fiche demandée (lib/ficheDemandee.ts) : par la page du dossier, avec son
// dossier, prise une fois par l'onglet Banque. Aucune écriture.
//
// Un module PUR.

/** Les filtres de l'onglet Banque, tels que ses boutons les nomment (BanqueTab.tsx). */
const FILTRES_NOMMES: Readonly<Record<string, StatutLigneBancaire>> = {
  'Non rapprochés': 'non_rapprochee',
  Rapprochés: 'rapprochee',
  Ignorés: 'ignoree',
}

/** Le filtre que le détail d'un point désigne dans Banque, ou nul : un nom inconnu ne se devine pas. */
export function filtreDeBanqueDuDetail(detail: string | undefined): StatutLigneBancaire | null {
  const trouve = detail?.match(/Dans Banque, filtre « ([^»]+) »/)
  return trouve ? FILTRES_NOMMES[trouve[1]] ?? null : null
}

export interface FiltreDeBanqueDemande {
  readonly dossierId: string
  readonly filtre: StatutLigneBancaire
}

/** La demande, si elle vise ce dossier ; nulle sinon. */
export function filtreDemandePour(demande: FiltreDeBanqueDemande | null | undefined, dossierId: string): FiltreDeBanqueDemande | null {
  return demande && demande.dossierId === dossierId ? demande : null
}
