import { categorieDeLaLigne, COLONNES_DES_CATEGORIES, type CategorieDeLaListe } from './categoriesCouvertesVue'
import { NATURES_ABSENTES, NATURES_ET_SEUILS_PROPRES_PREVUS, type NaturesDeLaFranchise } from './franchiseParNature'
import { NATURE_TAXABLE_PREVUE } from './franchiseDesRecettesTaxables'
import { lireTout } from './lectureComplete'
import { messageErreur } from './messageErreur'
import {
  caseDeLaLigne, COLONNES_DE_LA_CASE, COLONNES_DES_NATURES, natureDeLaLigne, naturesLues, type CaseLue, type NatureDeLaListe,
} from './naturesDeRecetteVue'
import { supabase } from './supabase'

// LA LECTURE DE LA CASE « PROFESSION À SEUILS PROPRES » ET DES NATURES DE RECETTE D'UN DOSSIER (TVA4-Q1 (A), TVA3-Q1 (A) ; la
// migration `natures_de_recette_et_seuils_propres`, la préparée 39, PAS APPLIQUÉE). Elle ne rejette jamais ; le drapeau
// `NATURES_ET_SEUILS_PROPRES_PREVUS` baissé, elle ne touche pas au réseau (`absentes`) : les tables ne sont pas en base, et les lire
// ferait échouer l'écran et la Vue d'ensemble. Lues en entier par `lireTout` (tri total, terminé par la clé primaire), sous des
// colonnes nommées : la case du dossier (une ligne au plus, sa clé est le dossier), ses natures et, pour la liste de la carte des
// catégories, les catégories du dossier ET les communes (une commune se marque pour ce dossier). Une lecture partielle, ratée ou
// d'une autre forme rend tout illisible : aucun geste, et le point de la Vue d'ensemble se tait. La nature « taxable » (TVACMP-Q1 (A),
// la préparée 43) n'est une forme que la base écrit que le drapeau `NATURE_TAXABLE_PREVUE` levé : baissé, une ligne qui la porte
// rend la lecture illisible, du côté fermé.

export type LectureDesNaturesDeRecette =
  | { dossierId: string; etat: 'absentes' }
  | {
      dossierId: string; etat: 'lues'; seuilsPropres: CaseLue | null; natures: NatureDeLaListe[]
      /** Nulles : la lecture ne les a pas demandées (l'onglet TVA, la Vue d'ensemble). */
      categories: CategorieDeLaListe[] | null
    }
  | { dossierId: string; etat: 'illisibles'; motif: string }

/** La case et les natures d'un dossier, et ses catégories si `avecLesCategories` ; ne rejette jamais. */
export function lireLesNaturesDeRecette(dossierId: string, avecLesCategories: boolean): Promise<LectureDesNaturesDeRecette> {
  return lireLesNaturesDeRecetteSelon(dossierId, NATURES_ET_SEUILS_PROPRES_PREVUS, avecLesCategories)
}

/** La même lecture, selon que les tables sont en base : les deux états du drapeau, que les tests jouent. */
export async function lireLesNaturesDeRecetteSelon(
  dossierId: string, prevus: boolean, avecLesCategories: boolean,
): Promise<LectureDesNaturesDeRecette> {
  if (!prevus) return { dossierId, etat: 'absentes' }
  try {
    const [cases, natures, categories] = await Promise.all([
      lireTout<unknown>((debut, fin) =>
        supabase.from('professions_a_seuils_propres').select(COLONNES_DE_LA_CASE, { count: 'exact' })
          .eq('dossier_id', dossierId).order('dossier_id').range(debut, fin),
      ),
      lireTout<unknown>((debut, fin) =>
        supabase.from('natures_de_recette_pour_la_franchise').select(COLONNES_DES_NATURES, { count: 'exact' })
          .eq('dossier_id', dossierId).order('id').range(debut, fin),
      ),
      avecLesCategories
        ? lireTout<unknown>((debut, fin) =>
          supabase.from('categories').select(COLONNES_DES_CATEGORIES, { count: 'exact' })
            .or(`dossier_id.eq.${dossierId},dossier_id.is.null`).order('ordre').order('id').range(debut, fin),
        )
        : Promise.resolve(null),
    ])
    if (!cases.complete) return { dossierId, etat: 'illisibles', motif: `la case : ${cases.motif ?? 'lecture incomplète'}` }
    if (!natures.complete) return { dossierId, etat: 'illisibles', motif: `les natures : ${natures.motif ?? 'lecture incomplète'}` }
    if (categories !== null && !categories.complete) {
      return { dossierId, etat: 'illisibles', motif: `les catégories : ${categories.motif ?? 'lecture incomplète'}` }
    }
    const laCase = cases.lignes.map((l) => caseDeLaLigne(l, dossierId))
    const lesNatures = natures.lignes.map((l) => natureDeLaLigne(l, dossierId, NATURE_TAXABLE_PREVUE))
    const lesCategories = categories === null ? null : categories.lignes.map((l) => categorieDeLaLigne(l, dossierId))
    if (laCase.length > 1 || laCase.some((c) => c === null)) {
      return { dossierId, etat: 'illisibles', motif: 'la case n’a pas la forme que la base écrit' }
    }
    if (lesNatures.some((n) => n === null)) return { dossierId, etat: 'illisibles', motif: 'une nature n’a pas la forme que la base écrit' }
    if (new Set(lesNatures.map((n) => n!.categorie_id)).size !== lesNatures.length) {
      return { dossierId, etat: 'illisibles', motif: 'deux natures pour une même catégorie, que la base n’écrit pas' }
    }
    if (lesCategories !== null && lesCategories.some((c) => c === null)) {
      return { dossierId, etat: 'illisibles', motif: 'une catégorie n’a pas la forme que la base écrit' }
    }
    return {
      dossierId, etat: 'lues', seuilsPropres: laCase[0] ?? null, natures: lesNatures as NatureDeLaListe[],
      categories: lesCategories as CategorieDeLaListe[] | null,
    }
  } catch (e) {
    return { dossierId, etat: 'illisibles', motif: messageErreur(e, 'la lecture a échoué') }
  }
}

/** La lecture, en entrée du jugement de la Vue d'ensemble (lib/franchiseParNature.ts). */
export function naturesDeLaFranchise(l: LectureDesNaturesDeRecette): NaturesDeLaFranchise {
  if (l.etat === 'absentes') return NATURES_ABSENTES
  if (l.etat === 'illisibles') return { etat: 'illisibles', dossierId: l.dossierId, motif: l.motif }
  return naturesLues(l.dossierId, l.seuilsPropres, l.natures)
}

/** La case et les natures d'un dossier, pour le point de la Vue d'ensemble : sans les catégories ; ne rejette jamais. */
export async function lireLesNaturesDeLaFranchise(dossierId: string): Promise<NaturesDeLaFranchise> {
  return naturesDeLaFranchise(await lireLesNaturesDeRecette(dossierId, false))
}
