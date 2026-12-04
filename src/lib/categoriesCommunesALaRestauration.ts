// LES CATÉGORIES COMMUNES À LA RESTAURATION (REVUE-Q1 (A), écrite le 01/12/2026 sur la recommandation, en autonomie : le
// cabinet n'avait pas encore répondu à la fiche).
//
// Une catégorie COMMUNE (`categories.dossier_id` nul) se réinsère seulement si son identifiant manque (`estLignePartagee`,
// `identiteLigne`, dans `restaurerSauvegarde`). Or la contrainte `unique (dossier_id, code)` ne heurte pas deux NULL : dans
// une base où la même catégorie existe sous un AUTRE identifiant — une base rebâtie par l'export sans
// `supabase/schema/reprise/categories_communes.sql`, dont la graine tire ses identifiants au hasard —, la réinsertion
// passait et doublait la catégorie pour tous les dossiers, sans un mot (mesuré sur une réplique, REPBASE-Q1). La
// restauration se refuse donc AVANT toute écriture, en nommant les codes et le remède.
//
// Le refus se juge sur une lecture des catégories communes faite EN ENTIER : lue en partie, ou refusée, la restauration ne
// peut pas dire qu'elle ne doublerait rien, et se refuse aussi, en le disant (le côté fermé).
//
// Les natures d'immobilisation communes ne suivent pas cette règle : elles n'ont aucune clé naturelle (ni code, ni
// contrainte d'unicité, le libellé seul, qui peut se répéter), et les rapprocher par leur libellé reviendrait à juger
// deux lignes égales sur un nom. Aucune migration n'en insère : une base rebâtie n'en a aucune, et chaque sauvegarde
// porte toutes celles que le dossier cite, réinsérées sous leur identifiant.
//
// Module pur : la lecture est faite par l'appelant (`restaurerSauvegarde`, et l'outil de la répétition), qui passe ce
// qu'il a lu.

import { estLignePartagee, identiteLigne } from './sauvegarde'
import { accorderLeGroupe, formeDuGroupe } from './pluriel'

type Ligne = Record<string, unknown>

/** Ce que l'appelant a lu des catégories communes de la base d'arrivée : en entier, ou pas. */
export type LectureDesCategoriesCommunes =
  | { lue: true; lignes: readonly Ligne[] }
  | { lue: false; raison: string }

export const REMEDE_DES_CATEGORIES_COMMUNES =
  'Dans une base rebâtie, jouer supabase/schema/reprise/categories_communes.sql avant de restaurer : il donne aux ' +
  'catégories communes leurs identifiants de production, et la restauration les retrouvera.'

/** Les catégories communes que la sauvegarde porte : celles que la restauration réinsérerait si leur clé manque. */
export function categoriesCommunesDeLaSauvegarde(contenu: Readonly<Record<string, readonly Ligne[] | undefined>>): Ligne[] {
  return (contenu.categories ?? []).filter((l) => estLignePartagee('categories', l))
}

/**
 * Les refus de la restauration devant les catégories communes : vide quand rien ne serait doublé. Une catégorie de la
 * sauvegarde déjà en base sous son identifiant est conservée (rien à juger) ; absente sous son identifiant, mais dont le
 * code y existe sous un autre, elle serait doublée — refus, codes nommés. Sans catégorie commune dans la sauvegarde,
 * aucune lecture n'est jugée.
 */
export function refusDesCategoriesCommunes(
  communesDeLaSauvegarde: readonly Ligne[],
  lecture: LectureDesCategoriesCommunes,
): string[] {
  if (communesDeLaSauvegarde.length === 0) return []
  if (!lecture.lue) {
    return [
      `Les catégories communes de cette base n'ont pas pu être lues en entier (${lecture.raison}) : la restauration ne peut ` +
        'pas vérifier qu’elle ne les doublerait pas. Relancer la restauration ; si le refus revient, vérifier que la base ' +
        'répond et que le compte qui restaure lit les catégories communes.',
    ]
  }
  const enBase = lecture.lignes.filter((l) => l.dossier_id == null)
  const identites = new Set(enBase.map((l) => identiteLigne('categories', l)))
  const codesEnBase = new Set(enBase.filter((l) => l.code != null).map((l) => String(l.code)))
  const codes: string[] = []
  for (const ligne of communesDeLaSauvegarde) {
    if (identites.has(identiteLigne('categories', ligne))) continue
    if (ligne.code == null) continue
    const code = String(ligne.code)
    if (codesEnBase.has(code) && !codes.includes(code)) codes.push(code)
  }
  if (codes.length === 0) return []
  return [
    `La sauvegarde porte ${accorderLeGroupe(codes.length, 'catégorie[s] commune[s] absente[s] de cette base sous [son|leur] identifiant, alors que [son|leur] code y existe déjà sous un autre')} ` +
      `: ${codes.map((c) => `« ${c} »`).join(', ')}. ${formeDuGroupe(codes.length, '[La|Les] réinsérer doublerait [cette catégorie|ces catégories]')} ` +
      `pour tous les dossiers (la base ne heurte pas deux codes communs). ${REMEDE_DES_CATEGORIES_COMMUNES}`,
  ]
}
