import { lireTout } from './lectureComplete'
import { AUCUNE_CITATION } from './relevesRetenusParLeRemede'
import type { CitationsDesMouvements } from './remedeDuReleve'
import { lireLesCitations } from './remedeDuReleveLecture'
import { argumentsDuRetrait, type RetraitDUnImport } from './retraitDUnImport'
import { supabase } from './supabase'

// LA LECTURE ET LE GESTE DU RETRAIT D'UN IMPORT DE RELEVÉ (IMPORT-COMPTE-Q1 et Q2 (A) ; lib/retraitDUnImport.ts), sous
// `RETRAIT_D_UN_IMPORT_PREVU`, levé le 29/12/2026, que seul l'onglet Banque lit.

/** Les identifiants d'une tranche de lecture : `in.(…)` voyage dans l'adresse de la requête, qu'un relevé de mille mouvements
 *  dépasserait (trente-sept caractères par identifiant). */
const TRANCHE = 100

/** Les pièces proposées sur les mouvements d'une tranche, lues en entier (nul sinon) : les mouvements qu'une proposition QUI ATTEND
 *  cite (`retire_le` nul), et par mouvement le nombre de celles ÉCARTÉES. Une proposition écartée ne se supprime jamais
 *  (`retirer_proposition` la date) : la compter parmi celles qui retiennent fermerait le retrait à jamais — la préparée la laisse
 *  partir avec son mouvement (relecture adverse du 25/12/2026) ; la confirmation le dit (REMEDEPROP-Q2 (A), reprise le 01/01/2027). */
async function lireLesPropositions(dossierId: string, ids: readonly string[]): Promise<{ quiAttendent: Set<string>; ecartees: Map<string, number> } | null> {
  try {
    const lues = await lireTout<{ ligne_bancaire_id: string | null; retire_le: string | null }>((debut, fin) => supabase.from('justificatifs_proposes')
      .select('ligne_bancaire_id, retire_le', { count: 'exact' })
      .eq('dossier_id', dossierId).in('ligne_bancaire_id', [...ids]).order('id').range(debut, fin))
    if (!lues.complete) return null
    const quiAttendent = new Set<string>()
    const ecartees = new Map<string, number>()
    for (const l of lues.lignes) {
      if (l.ligne_bancaire_id === null) continue
      if (l.retire_le == null) quiAttendent.add(l.ligne_bancaire_id)
      else ecartees.set(l.ligne_bancaire_id, (ecartees.get(l.ligne_bancaire_id) ?? 0) + 1)
    }
    return { quiAttendent, ecartees }
  } catch {
    return null
  }
}

/**
 * Ce qui cite les mouvements `ids` du dossier (les sept tables de `lireLesCitations`, les pièces proposées réduites à celles qui
 * attendent), LU EN ENTIER, tranche par tranche ; nul si une tranche est refusée, coupée ou partielle (ne rejette jamais) : le
 * retrait attend alors une relecture.
 */
export async function lireLesCitationsDuRetrait(dossierId: string, ids: readonly string[]): Promise<CitationsDesMouvements | null> {
  if (ids.length === 0) return AUCUNE_CITATION
  const reunies = {
    encaissements: new Set<string>(), ecritures: new Set<string>(), precisions: new Set<string>(), justificatifs: new Set<string>(),
    assuranceMaladie: new Set<string>(), ventilations: new Set<string>(), reglementsGroupes: new Set<string>(),
  }
  const justificatifsEcartes = new Map<string, number>()
  for (let debut = 0; debut < ids.length; debut += TRANCHE) {
    const tranche = ids.slice(debut, debut + TRANCHE)
    const [lues, propositions] = await Promise.all([lireLesCitations(dossierId, tranche), lireLesPropositions(dossierId, tranche)])
    if (lues === null || propositions === null) return null
    for (const cle of Object.keys(reunies) as (keyof typeof reunies)[]) {
      for (const id of cle === 'justificatifs' ? propositions.quiAttendent : lues[cle]) reunies[cle].add(id)
    }
    // Un mouvement n'est que d'une tranche : ses propositions écartées s'y comptent toutes.
    for (const [id, n] of propositions.ecartees) justificatifsEcartes.set(id, n)
  }
  return { ...reunies, justificatifsEcartes }
}

/** Ce que `retirer_import_de_releve` rend : la trace écrite et le nombre de mouvements retirés. */
export interface RetraitFait { retrait: string; mouvements: number }

/**
 * Retire l'import `r` — ses mouvements, et son contrôle s'il en a un —, s'il est TOUJOURS tel que l'écran l'a lu (son contrôle et sa
 * période, ou sans contrôle le premier et le dernier jour de ses mouvements, et leur nombre ; `argumentsDuRetrait`) : la fonction le
 * rejuge en entier, sous les verrous du relevé, et refuse (23514) aux mots que l'écran a dits avant le clic. L'erreur se rend à
 * l'écran, qui la dit (une coupure : peut-être fait) ; une réponse sans trace se rend nulle.
 */
export async function retirerLImportDuReleve(dossierId: string,
  r: Pick<RetraitDUnImport, 'compte_bancaire_id' | 'source_fichier' | 'controle' | 'lot' | 'mouvements'>) {
  const { data, error } = await supabase.rpc('retirer_import_de_releve', argumentsDuRetrait(dossierId, r))
  const fait = data !== null && typeof data === 'object' && typeof (data as { retrait?: unknown }).retrait === 'string'
    ? data as RetraitFait : null
  return { data: fait, error }
}
