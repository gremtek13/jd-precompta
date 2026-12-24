// Les types du contre-calcul indépendant de la 2035 (contreCalcul2035.mjs), pour src/lib/contreCalcul2035.test.ts.

/** Une ligne du formulaire : une case porteuse, ou un code qui en alimente deux (BW, BZ, BU, BY, IJ), ou « hors » de la 2035. */
export type CodeDeLigne = 'AA' | 'AB' | 'AC' | 'AE' | 'AF' | 'BA' | 'BB' | 'BC' | 'BD' | 'JY' | 'BS' | 'BV' | 'BF' | 'BG' | 'BH' | 'BJ' | 'BK'
  | 'BM' | 'BN' | 'BP' | 'CH' | 'BW' | 'BZ' | 'BU' | 'BY' | 'IJ' | 'hors'

export interface VehiculeAuBareme {
  designation?: string; type: 'voiture' | 'moto' | 'cyclomoteur'; puissance?: number; km: number; electrique: boolean
}
export interface Fraction { numerateur: number; denominateur: number }
/** La sortie d'un bien : la date de la cession, du rebut ou du retrait, le prix (la valeur vénale d'un retrait, 0 d'un rebut). */
export interface SortieDuBien {
  date: string; prix: number; nature?: 'cession' | 'rebut' | 'retrait'
  /** La part professionnelle d'un bien mixte ; absente, le bien entier. */
  quotePart?: Fraction
  /** La part DÉDUITE du cumul repris, quand le cabinet la dit ; absente, le cumul repris compte comme déduit. */
  deduitsDuCumulRepris?: number
  /** Le taux de l'exonération de l'art. 151 septies retenu par le déclarant ; absent, aucune. */
  exoneration?: Fraction
  /** Un véhicule plafonné (art. 39, 4) ou sous le barème : hors du champ de l'outil, dit en anomalie. */
  baseDeductible?: number; anneesSousBareme?: number[]
}
export interface BienDuRegistre {
  designation?: string; valeur: number; miseEnService: string; duree: number; cumulRepris?: { montant: number; au: string }
  /** La date d'acquisition, d'où courent les deux ans ; absente, la mise en service. */
  acquisition?: string
  sortie?: SortieDuBien
}
export interface ResultatDeLaSortie {
  vnc: number; pratiques: number; prix: number; resultat: number; deduits: number; deuxAns: boolean; courtTerme: number; longTerme: number
}
export interface FaitsHorsDuFec {
  exercice: number; debut?: string; fin?: string
  /** Obligatoire pour un FEC à dix-huit champs ; à vingt-deux, la NatOp suffit et les faits la contredisent au besoin. */
  lignesDesComptes?: Record<string, CodeDeLigne>
  /** Les pièces (PieceRef) dont les lignes de charge ou de produit sont hors de la 2035 — une écriture libre sans poste sur un
   *  compte que d'autres lignes de l'année emploient : le classement par compte ne la dit pas. */
  piecesHorsDeLa2035?: string[]
  /** La CSG-CRDS payée dans l'année (l'avis de l'Urssaf), paiements depuis le compte personnel compris, NETTE de celle des
   *  échéances remboursées (une régularisation en faveur du praticien la rend). */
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
  vingtDeux: boolean; ecartsDeclares: EcartDeclare[]
  plusEtMoinsValues: {
    sorties: (ResultatDeLaSortie & { designation: string | null; date: string; exoneration: Fraction | null })[]
    courtTerme: number; longTerme: number; exonereCourt: number; exonereLong: number
  }
  detail: Record<string, Record<string, number>>; horsDuChamp: string[]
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
export function deuxAnsApres(date: string): string
export function resultatDeLaSortie(bien: BienDuRegistre): ResultatDeLaSortie | { refus: string }
export function contreCalculer2035(octets: Uint8Array, faits: FaitsHorsDuFec): ContreCalcul2035
export function confronter(contreCalcul: ContreCalcul2035, cases: Record<string, number>, arrondies: Record<string, number> | null): EcartAvecLApplication[]
