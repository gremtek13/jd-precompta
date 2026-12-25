// LE CABINET CRÉÉ PAR ERREUR, À L'ÉCRAN (CABNEUF-Q1 (A), 14/12/2026). `delete-cabinet` supprime un cabinet SANS AUCUN DOSSIER,
// dont l'équipe n'est que son comptable en chef, avec ce chef — jamais sans confirmation : son premier refus (409) porte
// l'adresse du chef sous `chefAConfirmer`, la page « Comptes master » la fait taper, puis rappelle avec `chefConfirme`, que la
// fonction compare à l'adresse relue. Un cabinet qui a des dossiers, ou d'autres membres, reste refusé comme hier.
// Pur : ce que la page lit du refus, et ce qu'elle en dit. La copie du corps se prend par `copieDuRefus`
// (lib/creationDesComptes.ts), avant `extraireErreurFonction`, qui lit l'original.

import { accorderLeGroupe, formeDuGroupe } from './pluriel'

/** Le champ du refus qui nomme le chef à confirmer. */
export const MARQUEUR_DU_CHEF_A_CONFIRMER = 'chefAConfirmer'
/** Le champ du corps du second appel, qui porte l'adresse confirmée. */
export const CHAMP_DU_CHEF_CONFIRME = 'chefConfirme'

/** L'adresse du chef que le corps d'un refus demande de confirmer, ou null : seul un texte de la forme d'une adresse compte. */
export function chefAConfirmerDe(corps: unknown): string | null {
  if (corps === null || typeof corps !== 'object' || Array.isArray(corps)) return null
  const adresse = (corps as Record<string, unknown>)[MARQUEUR_DU_CHEF_A_CONFIRMER]
  return typeof adresse === 'string' && /^[^\s@]+@[^\s@]+$/.test(adresse) ? adresse : null
}

/** La copie d'un refus nomme-t-elle un chef à confirmer ? Absente, illisible ou d'une autre forme : null. */
export async function chefAConfirmerDuRefus(copie: Response | null): Promise<string | null> {
  if (copie === null) return null
  try {
    return chefAConfirmerDe(await copie.json())
  } catch {
    return null
  }
}

/** Le corps de l'appel : la confirmation n'y figure qu'au second, sous l'adresse que le refus a nommée. */
export function corpsDeLaSuppression(cabinetId: string, chefConfirme: string | null): Record<string, unknown> {
  return chefConfirme === null ? { cabinetId } : { cabinetId, [CHAMP_DU_CHEF_CONFIRME]: chefConfirme }
}

/** La seconde confirmation, qui nomme l'adresse du chef et ce qui part avec lui. */
export function descriptionDeLaSuppressionAvecSonChef(nomDuCabinet: string, adresseDuChef: string): string {
  return `Le cabinet « ${nomDuCabinet} » n’a aucun dossier, et son équipe n’est que son comptable en chef, ${adresseDuChef}. `
    + 'Il part avec le cabinet : son rôle, et son compte s’il ne sert nulle part ailleurs (un compte de super-administrateur ou '
    + 'qui porte un accès client reste). Ni l’un ni l’autre ne se rétablit.'
}

// LES RÈGLES APPRISES « POUR TOUT LE CABINET », NOMMÉES PAR LA CONFIRMATION (relecture adverse du 25/12/2026). Une règle de
// `tiers_categories_cabinet` (FichePiece, CategoriserTiersModal) cite son cabinet par une clé SANS action : sur une catégorie
// commune, elle retient la ligne du cabinet vidé de ses dossiers et de son équipe, et `delete-cabinet` le refuse (409, ses mots).
// La préparée n° 101 (`regles_du_cabinet_avec_lui`) passe cette clé en cascade : les règles partiront alors avec lui. La
// confirmation ne les nommait ni dans un cas ni dans l'autre. Leur compte se lit sous la session du super-administrateur
// (`admin_du_cabinet`, qui l'inclut), en entier — un compte exact, jamais une page — ; non lu, la confirmation le dit.

/** La migration n° 101 est-elle en base ? Baissé jusqu'à son collage : ses règles retiennent encore le cabinet. À lever dans le
 *  même commit que son fichier entre dans supabase/schema/. */
export const REGLES_PARTENT_AVEC_LE_CABINET_EN_BASE = false

/** Le compte des règles du cabinet à supprimer : en cours de lecture, lu, ou illisible (avec son motif). */
export type LectureDesReglesDuCabinet =
  | { etat: 'en_cours' }
  | { etat: 'lue'; nombre: number }
  | { etat: 'illisible'; motif: string }

/** La phrase que la confirmation ajoute sur ces règles, selon leur compte et selon que la base les fait partir avec lui. */
export function phraseDesReglesDuCabinet(lecture: LectureDesReglesDuCabinet, partentAvecLui: boolean): string {
  if (lecture.etat === 'en_cours') return 'Ses règles de catégorie apprises « pour tout le cabinet » se comptent…'
  if (lecture.etat === 'illisible') {
    return `Ses règles de catégorie apprises « pour tout le cabinet » n’ont pas pu être comptées (${lecture.motif}) : s’il en a, `
      + (partentAvecLui ? 'elles partent avec lui, sans retour.' : 'elles le retiennent en base, et la suppression sera refusée.')
  }
  const n = lecture.nombre
  if (n === 0) return 'Il n’a appris aucune règle de catégorie « pour tout le cabinet ».'
  if (partentAvecLui) {
    return `${formeDuGroupe(n, 'Part[ent]')} aussi avec lui, sans retour : ${accorderLeGroupe(n, 'règle[s] de catégorie apprise[s] « pour tout le cabinet »')}.`
  }
  return `${accorderLeGroupe(n, 'règle[s] de catégorie apprise[s] « pour tout le cabinet » le [retient|retiennent] encore en base')} : `
    + `tant qu’${formeDuGroupe(n, '[elle reste|elles restent]')}, la suppression est refusée, et aucun écran ne ${formeDuGroupe(n, '[la|les]')} `
    + `retire. ${formeDuGroupe(n, '[Elle se retire|Elles se retirent]')} depuis le tableau de bord de Supabase (table `
    + 'tiers_categories_cabinet, celles de ce cabinet).'
}
