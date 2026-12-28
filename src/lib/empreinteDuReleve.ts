// L'EMPREINTE DU FICHIER D'UN RELEVÉ IMPORTÉ, GARDÉE AVEC SON CONTRÔLE (BANQUENEUF4-Q1 (A), réponse du cabinet du 27/12/2026 : « Garder
// l'empreinte à l'import (une migration à préparer, non destructive) ; les relevés d'avant restent « non gardée ». » ; la préparée
// n° 191 `empreinte_du_fichier_d_un_releve`, en production depuis le 28/12/2026, 341, par l'outil, sur l'accord du cabinet :
// supabase/schema/20261228190650_empreinte_du_fichier_d_un_releve.sql).
//
// LE CONSTAT (BANQUENEUF3-Q1 (A)) : la piste d'audit du solde d'ouverture d'un compte ajouté cite le relevé dont la base a lu le solde
// initial, par sa période et son solde initial lus en base, et dit « empreinte de son fichier non gardée par la base » : le contrôle
// d'un relevé ne garde que le nom de son fichier.
//
// CE QUE CE MODULE PORTE, sans import (une feuille, que l'onglet Banque, la lecture et les exports lisent) : le drapeau, la forme que
// la base garde (sa contrainte, confrontée au texte de la préparée par empreinteDuReleve.test.ts), et le calcul — le SHA-256 des
// octets que l'aperçu de l'import a lus, en hexadécimal minuscule, la forme de `hashFichier` (lib/extraction.ts, que ce module
// n'importe pas : il importe le client Supabase). Ce qui l'écrit : `enregistrerControleReleve` (lib/controlesReleves.ts), dans l'upsert
// du contrôle ; ce qui la lit : la piste d'audit (lib/soldeDOuvertureDesExports.ts, `citationDesRelevesDuSoldeDOuverture`).
//
// RIEN DE RÉTROACTIF : un contrôle d'avant la migration reste sans empreinte, et la piste le dit « non gardée », comme aujourd'hui.
// Une empreinte que le navigateur ne sait pas calculer (un contexte sans `crypto.subtle`) part nulle, jamais devinée.
//
// DERRIÈRE `EMPREINTE_DU_RELEVE_PREVUE`, LEVÉ avec la migration rangée dans l'export (28/12/2026). Baissé — son état d'avant, que
// les tests gardent par un accesseur —, l'import ne calcule rien et ne nomme pas la colonne (l'écriture d'hier, à l'octet), la lecture
// des relevés cités ne la demande pas, la piste reste celle d'hier. Son retour (supabase/preparees/retour/, à coller) retire la
// colonne : le drapeau se baisse d'abord.

/** BANQUENEUF4-Q1 (A) : la colonne `controles_releves_bancaires.empreinte_du_fichier` en base (la n° 191, 341). Baissé : rien. */
export const EMPREINTE_DU_RELEVE_PREVUE: boolean = true

/** La colonne de la préparée, et le nom de sa contrainte de forme. */
export const COLONNE_DE_L_EMPREINTE_DU_RELEVE = 'empreinte_du_fichier' as const
export const CONTRAINTE_DE_L_EMPREINTE_DU_RELEVE = 'controles_releves_bancaires_empreinte_du_fichier' as const

/** La forme que la base garde : soixante-quatre chiffres hexadécimaux minuscules, rien d'autre (la contrainte de la préparée). */
export const FORME_DE_L_EMPREINTE_DU_RELEVE = /^[0-9a-f]{64}$/

/** Une empreinte que la base garde : une chaîne de la forme, jamais autre chose. */
export function estUneEmpreinteDeReleve(valeur: unknown): valeur is string {
  return typeof valeur === 'string' && FORME_DE_L_EMPREINTE_DU_RELEVE.test(valeur)
}

/**
 * L'empreinte des octets d'un relevé, tels que l'aperçu les a lus : leur SHA-256, en hexadécimal minuscule. Nulle si le navigateur ne
 * sait pas la calculer (un contexte sans `crypto.subtle`, une erreur du calcul) : jamais devinée, et l'import passe sans elle. Ne
 * rejette jamais.
 */
export async function empreinteDuFichierDuReleve(octets: Uint8Array<ArrayBuffer>): Promise<string | null> {
  try {
    const subtil = globalThis.crypto?.subtle
    if (!subtil) return null
    const condensat = await subtil.digest('SHA-256', octets)
    const hex = Array.from(new Uint8Array(condensat), (b) => b.toString(16).padStart(2, '0')).join('')
    return estUneEmpreinteDeReleve(hex) ? hex : null
  } catch {
    return null
  }
}
