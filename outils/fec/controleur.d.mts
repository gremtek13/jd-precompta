// Les types du contrôleur indépendant du FEC (controleur.mjs), pour src/lib/controleurDuFec.test.ts.
export interface LigneControlee {
  numero: number; journal: string; journalLib: string; ecriture: string; date: string; compte: string; compteLib: string
  pieceRef: string; pieceDate: string; libelle: string; debit: number; credit: number; champs: string[]
}
export interface ControleDuFec {
  fautes: string[]; remarques: string[]; lignes: LigneControlee[]; entete: string[]; ecritures: number; vingtDeux: boolean
  journaux: string[]; total: { debit: number; credit: number }
}
export interface OptionsDuControle {
  encodage?: 'utf-8' | 'windows-1252'; exercice?: number | null; fin?: string; numerotation?: 'par_journal' | 'globale'
}
export const ENTETE_18: string[]
export const ENTETE_22: string[]
/** Le plan comptable général au 1er janvier 2026, recopié de src/lib/compteAuPlanGeneral.ts. */
export const COMPTES_A_DEUX_CHIFFRES_PCG: ReadonlySet<string>
export const RACINES_PCG: ReadonlySet<string>
export function compteAuPlan(compte: string): 'faute' | 'remarque' | null
export function dateLue(t: string): string | null
export function centimes(t: string): number | null
export function decoder(octets: Uint8Array, encodage: 'utf-8' | 'windows-1252'): { texte: string | null; fautes: string[] }
export function controlerLeFec(octets: Uint8Array, options?: OptionsDuControle): ControleDuFec
export function nomsDeLArchive(zip: Uint8Array): string[]
export function controlerLExportAcd(octetsDuFec: Uint8Array, octetsDuZip: Uint8Array, nomDuFec: string, longueur: number, exercice?: number | null):
  ControleDuFec & { fichiers: number; piecesDuFec: number }
export function posteDuCompte(compte: string): string | null
export function confronterA2035(fec: ControleDuFec, cases: Record<string, number>, banque: { compte: string; releve: number } | null): {
  ecarts: string[]; lignes: { poste: string; fec: string; declaration: string; ecart: string }[]
  recettes: string; charges: string; bv: string; resultat: string; soldeBanque: string | null
}
