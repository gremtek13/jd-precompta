// Les types du contre-calcul indépendant de la 2035 (contreCalcul2035.mjs), pour src/lib/contreCalcul2035.test.ts.

/** Une ligne du formulaire : une case porteuse, ou un code qui en alimente deux (BW, BZ, BU, BY, IJ), ou « hors » de la 2035. */
export type CodeDeLigne = 'AA' | 'AB' | 'AC' | 'AE' | 'AF' | 'BA' | 'BB' | 'BC' | 'BD' | 'JY' | 'BS' | 'BV' | 'BF' | 'BG' | 'BH' | 'BJ' | 'BK'
  | 'BM' | 'BN' | 'BP' | 'CH' | 'BW' | 'BZ' | 'BU' | 'BY' | 'IJ' | 'hors'

export interface VehiculeAuBareme {
  designation?: string; type: 'voiture' | 'moto' | 'cyclomoteur'; puissance?: number; km: number; electrique: boolean
}
export interface BienDuRegistre {
  designation?: string; valeur: number; miseEnService: string; duree: number; cumulRepris?: { montant: number; au: string }
}
export interface FaitsHorsDuFec {
  exercice: number; debut?: string; fin?: string
  /** Obligatoire pour un FEC à dix-huit champs ; à vingt-deux, la NatOp suffit et les faits la contredisent au besoin. */
  lignesDesComptes?: Record<string, CodeDeLigne>
  /** La CSG-CRDS payée dans l'année (l'avis de l'Urssaf), paiements depuis le compte personnel compris. */
  csgCrdsPayee?: number
  bkSansNature?: number
  cfpCurpsEnBS?: boolean
  bareme?: { option: boolean; compte?: string; vehicules: VehiculeAuBareme[] } | null
  immobilisations?: BienDuRegistre[]
  saisies?: Record<string, number>
}
export interface EcartDeclare { id: string; cases: string[]; regle: string; renvoi: string }
export interface ContreCalcul2035 {
  annee: number; cents: Record<string, number>; arrondies: Record<string, number>; anomalies: string[]; remarques: string[]
  vingtDeux: boolean; ecartsDeclares: EcartDeclare[]; detail: Record<string, Record<string, number>>; horsDuChamp: string[]
}
export interface EcartAvecLApplication { case: string; unite: 'centime' | 'euro'; application: number; contreCalcul: number }

export const RUBRIQUES: Record<string, { cadre: 'recettes' | 'depenses' | 'resultat'; ligne: string; aDeduire?: boolean }>
export const CODES_DE_LIGNE: Record<string, { porteuse: string; aussi: string | null }>
export const ECARTS_DECLARES: EcartDeclare[]
export const CASES_ALIMENTEES: string[]
export const CASES_CALCULEES: string[]
export function codeDeLaNatOp(natOp: string): string | null
export function aLEuro(centimes: number): number
export function indemniteKilometrique(annee: number, v: VehiculeAuBareme): { centimes: number; refus?: undefined } | { refus: string; centimes?: undefined }
export function dotationDeLExercice(bien: BienDuRegistre, annee: number): number
export function contreCalculer2035(octets: Uint8Array, faits: FaitsHorsDuFec): ContreCalcul2035
export function confronter(contreCalcul: ContreCalcul2035, cases: Record<string, number>, arrondies: Record<string, number> | null): EcartAvecLApplication[]
