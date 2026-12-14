// LE CABINET CRÉÉ PAR ERREUR, À L'ÉCRAN (CABNEUF-Q1 (A), 14/12/2026). `delete-cabinet` supprime un cabinet SANS AUCUN DOSSIER,
// dont l'équipe n'est que son comptable en chef, avec ce chef — jamais sans confirmation : son premier refus (409) porte
// l'adresse du chef sous `chefAConfirmer`, la page « Comptes master » la fait taper, puis rappelle avec `chefConfirme`, que la
// fonction compare à l'adresse relue. Un cabinet qui a des dossiers, ou d'autres membres, reste refusé comme hier.
// Pur : ce que la page lit du refus, et ce qu'elle en dit. La copie du corps se prend par `copieDuRefus`
// (lib/creationDesComptes.ts), avant `extraireErreurFonction`, qui lit l'original.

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
