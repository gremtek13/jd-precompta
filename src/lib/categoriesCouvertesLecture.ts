import { CATEGORIES_COUVERTES_PREVUES } from './categoriesCouvertesEnBase'
import {
  categorieDeLaLigne, COLONNES_DES_CATEGORIES, COLONNES_DES_MARQUES, COLONNES_DES_MOUVEMENTS, COLONNES_DES_PIECES,
  depenseDeLaPiece, depenseDuMouvement, marqueDeLaLigne, type CategorieDeLaListe, type DepenseClassee, type MarqueLue,
} from './categoriesCouvertesVue'
import { lireTout } from './lectureComplete'
import { messageErreur } from './messageErreur'
import { supabase } from './supabase'

// LA LECTURE DES CATÉGORIES COUVERTES PAR LES 2 % (conception 67, § 6, point 2, MEDS3). Elle ne rejette jamais ; le drapeau
// `CATEGORIES_COUVERTES_PREVUES` baissé, elle ne touche pas au réseau (`absentes`) : la table n'est pas en base, et la lire ferait
// échouer la section. Lues en entier par `lireTout` (tri total, terminé par la clé primaire), sous des colonnes nommées : les
// catégories du dossier ET les communes (que la liste montre sous le refus de la garde), et les marques du dossier ; une lecture
// partielle, ratée ou d'une autre forme rend la liste illisible : aucun geste. Les dépenses de l'exercice classées sous une
// catégorie (les pièces hors des ventes, datées de l'exercice ; les débits du relevé de l'exercice) se lisent à part, pour la seule
// attention du renoncement : leur lecture ratée tait l'attention et le dit, sans retenir les gestes de la liste.

export type DepensesDeLExercice =
  | { etat: 'lues'; depenses: DepenseClassee[] }
  | { etat: 'illisibles'; motif: string }

export type LectureDesCategoriesCouvertes =
  | { dossierId: string; annee: number; etat: 'absentes' }
  | { dossierId: string; annee: number; etat: 'lues'; categories: CategorieDeLaListe[]; marques: MarqueLue[]; depenses: DepensesDeLExercice }
  | { dossierId: string; annee: number; etat: 'illisibles'; motif: string }

/** Les catégories couvertes d'un dossier et ses dépenses classées de l'exercice ; ne rejette jamais. */
export function lireLesCategoriesCouvertes(dossierId: string, annee: number): Promise<LectureDesCategoriesCouvertes> {
  return lireLesCategoriesCouvertesSelon(dossierId, annee, CATEGORIES_COUVERTES_PREVUES)
}

/** La même lecture, selon que la table est en base : les deux états du drapeau, que les tests jouent. */
export async function lireLesCategoriesCouvertesSelon(dossierId: string, annee: number, prevues: boolean): Promise<LectureDesCategoriesCouvertes> {
  if (!prevues) return { dossierId, annee, etat: 'absentes' }
  const debutDeLAnnee = `${annee}-01-01`
  const finDeLAnnee = `${annee}-12-31`
  try {
    const [categories, marques, pieces, mouvements] = await Promise.all([
      lireTout<unknown>((debut, fin) =>
        supabase.from('categories').select(COLONNES_DES_CATEGORIES, { count: 'exact' })
          .or(`dossier_id.eq.${dossierId},dossier_id.is.null`).order('ordre').order('id').range(debut, fin),
      ),
      lireTout<unknown>((debut, fin) =>
        supabase.from('categories_couvertes_par_les_2_pourcent').select(COLONNES_DES_MARQUES, { count: 'exact' })
          .eq('dossier_id', dossierId).order('id').range(debut, fin),
      ),
      lireTout<unknown>((debut, fin) =>
        supabase.from('pieces').select(COLONNES_DES_PIECES, { count: 'exact' })
          .eq('dossier_id', dossierId).not('categorie_id', 'is', null)
          .gte('date_piece', debutDeLAnnee).lte('date_piece', finDeLAnnee).order('id').range(debut, fin),
      ),
      lireTout<unknown>((debut, fin) =>
        supabase.from('lignes_bancaires').select(COLONNES_DES_MOUVEMENTS, { count: 'exact' })
          .eq('dossier_id', dossierId).not('categorie_id', 'is', null)
          .gte('date', debutDeLAnnee).lte('date', finDeLAnnee).order('id').range(debut, fin),
      ),
    ])
    if (!categories.complete) return { dossierId, annee, etat: 'illisibles', motif: `les catégories : ${categories.motif ?? 'lecture incomplète'}` }
    if (!marques.complete) return { dossierId, annee, etat: 'illisibles', motif: `les marques : ${marques.motif ?? 'lecture incomplète'}` }
    const lesCategories = categories.lignes.map((l) => categorieDeLaLigne(l, dossierId))
    const lesMarques = marques.lignes.map((l) => marqueDeLaLigne(l, dossierId))
    if (lesCategories.some((c) => c === null)) return { dossierId, annee, etat: 'illisibles', motif: 'une catégorie n’a pas la forme que la base écrit' }
    if (lesMarques.some((m) => m === null)) return { dossierId, annee, etat: 'illisibles', motif: 'une marque n’a pas la forme que la base écrit' }
    if (new Set(lesMarques.map((m) => m!.categorie_id)).size !== lesMarques.length) {
      return { dossierId, annee, etat: 'illisibles', motif: 'deux marques pour une même catégorie, que la base n’écrit pas' }
    }
    return {
      dossierId, annee, etat: 'lues', categories: lesCategories as CategorieDeLaListe[], marques: lesMarques as MarqueLue[],
      depenses: !pieces.complete ? { etat: 'illisibles', motif: `les pièces : ${pieces.motif ?? 'lecture incomplète'}` }
        : !mouvements.complete ? { etat: 'illisibles', motif: `le relevé : ${mouvements.motif ?? 'lecture incomplète'}` }
          : depensesLues(pieces.lignes, mouvements.lignes),
    }
  } catch (e) {
    return { dossierId, annee, etat: 'illisibles', motif: messageErreur(e, 'la lecture a échoué') }
  }
}

/** Les pièces et les mouvements lus en entier, en dépenses classées : une ligne d'une autre forme rend l'attention illisible. */
function depensesLues(pieces: unknown[], mouvements: unknown[]): DepensesDeLExercice {
  const depenses = [...pieces.map(depenseDeLaPiece), ...mouvements.map(depenseDuMouvement)]
  if (depenses.some((d) => d === undefined)) return { etat: 'illisibles', motif: 'une ligne n’a pas la forme que la base écrit' }
  return { etat: 'lues', depenses: depenses.filter((d): d is DepenseClassee => d !== null && d !== undefined) }
}
