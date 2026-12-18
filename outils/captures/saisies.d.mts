// Les types de saisies.mjs, pour le test qui garde ses listes (src/lib/saisiesDuBanc.test.ts) : seules les données se lisent ici,
// les fonctions des parcours (qui prennent une page de Playwright) restent opaques.

export interface SaisieDuBanc {
  readonly tape: string
  /** Le nombre qui doit partir ; `null` : la saisie se refuse, rien ne part. */
  readonly part: number | null
}

export interface ParcoursDuBanc {
  readonly nom: string
  readonly chemin: string
  readonly largeur?: number
  readonly leviers?: Readonly<Record<string, string>>
  readonly regle: string
  readonly saisies?: readonly SaisieDuBanc[]
  /** L'écriture attendue : `rpc <fonction>`, ou `<insert|update> <table>`. */
  readonly cible: string
  readonly avecAttendu?: Readonly<Record<string, number>>
  readonly preparer: unknown
  readonly champ: unknown
  readonly bouton: unknown
  readonly lire: unknown
}

export interface PrerempliDuBanc {
  readonly nom: string
  readonly chemin: string
  readonly cible: string
  readonly attendu: number
  /** Le texte que le champ pré-rempli doit montrer, quand le banc le juge aussi. */
  readonly ecran?: string
  readonly avecAttendu?: Readonly<Record<string, number>>
}

export const LANGUES: readonly string[]
export const TEMOIN_DE_LA_LANGUE: Readonly<Record<string, number>>
export const SAISIES: readonly SaisieDuBanc[]
export const PARCOURS: readonly ParcoursDuBanc[]
export const PREREMPLIS: readonly PrerempliDuBanc[]
