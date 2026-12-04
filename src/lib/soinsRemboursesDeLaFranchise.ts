import { chiffreDAffairesDesSources, type SourcesDuChiffreDAffaires } from './hausseDuChiffreDAffaires'
import type { ModeComptable } from './types'

// LES SOINS REMBOURSÉS PAR L'ASSURANCE MALADIE, HORS DU CHIFFRE D'AFFAIRES DE LA FRANCHISE EN BASE (TVA-186, en partie ;
// comparaison n° 3, rang 02, le 04/12/2026). Le praticien de santé en franchise pour une activité non exonérée (expertise,
// formation, enseignement) voyait ses soins comptés dans le cumul que lib/seuilsDeLaFranchise.ts confronte aux seuils : le point
// pouvait dire un dépassement qui n'existe pas.
//
// LA RÈGLE (lue le 04/12/2026) : le chiffre d'affaires qui s'apprécie au regard des seuils exclut les opérations exonérées (CGI,
// art. 293 D, I), et les soins dispensés aux personnes par les membres des professions médicales et paramédicales, exonérés par
// l'art. 261, 4, 1° du CGI, en sont exclus (BOI-TVA-DECLA-40-10-10-20260701, § 230).
//
// CE QUI SE PROUVE SANS RIEN DEMANDER : un crédit du relevé ASSOCIÉ à des paiements de l'assurance maladie (NOE5,
// lib/rapprochementAssuranceMaladie.ts) en est entièrement fait — l'association exige
// leur somme au centime —, et l'assurance maladie ne rembourse que des actes de soins. Ce crédit, le débit associé d'une
// régularisation et la pièce de vente qu'ils paient (un acte de soins, entière) ne comptent donc pas : leur contribution exacte
// se tire du MÊME moteur (`chiffreDAffairesDesSources`), les sources entières moins les sources privées d'eux, jamais un montant
// recopié de l'association. Retirer ne fait qu'approcher le
// chiffre de l'art. 293 D : les autres soins (payés par le patient, par une complémentaire hors de l'association) restent
// comptés — la nature exonérée d'une recette attend TVA3-Q1 —, et la phrase le dit.
//
// MUET SUR UNE LECTURE PARTIELLE : des associations lues en partie, ou d'un autre dossier, et rien ne se juge (le motif).
// PUR : ni base ni horloge ; la lecture est dans lib/seuilsDeLaFranchiseLecture.ts.

/** Les associations, telles que la lecture les rend : lues en entier, ou le motif. */
export type AssociationsDeLaFranchise =
  | { complete: true; lignes: readonly { dossier_id: string; ligne_bancaire_id: string }[] }
  | { complete: false; motif: string }

/** Les identifiants des mouvements associés à un paiement de l'assurance maladie ; une lecture partielle, ou une ligne d'un autre
 *  dossier, rend le motif. */
export function mouvementsDesSoinsRembourses(
  dossierId: string, associations: AssociationsDeLaFranchise,
): { ok: true; mouvements: ReadonlySet<string> } | { ok: false; motif: string } {
  if (!associations.complete) return { ok: false, motif: associations.motif }
  if (associations.lignes.some((a) => a.dossier_id !== dossierId)) {
    return { ok: false, motif: 'une association rendue n’est pas de ce dossier' }
  }
  return { ok: true, mouvements: new Set(associations.lignes.map((a) => a.ligne_bancaire_id)) }
}

/** Le chiffre d'affaires de la franchise, en centimes, hors des mouvements associés ; et ce que ces mouvements y comptaient
 *  (`soinsRembourses`, la différence exacte des deux calculs du même moteur, signée). */
export function chiffresDeLaFranchise(
  s: SourcesDuChiffreDAffaires, mouvements: ReadonlySet<string>, assujettiTva: boolean, mode: ModeComptable,
):
  | { ok: true; chiffreDAffaires: (debut: string, fin: string) => number; soinsRembourses: (debut: string, fin: string) => number }
  | { ok: false; motif: string } {
  const entier = chiffreDAffairesDesSources(s, assujettiTva, mode)
  if (!entier.ok) return entier
  if (mouvements.size === 0) return { ok: true, chiffreDAffaires: entier.chiffreDAffaires, soinsRembourses: () => 0 }
  // La pièce de vente qu'un mouvement associé paie — rapprochée de lui, ou une part de son virement groupé — est un acte de
  // soins, ENTIÈRE : retirer le seul mouvement la laisserait compter à sa date (sa part non payée, `rattachement.ts`).
  const piecesDesSoins = new Set<string>()
  for (const l of s.lignes) if (mouvements.has(l.id) && l.piece_id) piecesDesSoins.add(l.piece_id)
  for (const r of s.reglements) if (mouvements.has(r.ligne_bancaire_id) && r.piece_id) piecesDesSoins.add(r.piece_id)
  const hors = chiffreDAffairesDesSources({
    ...s,
    lignes: s.lignes.filter((l) => !mouvements.has(l.id)),
    piecesDeVente: s.piecesDeVente.filter((p) => !piecesDesSoins.has(p.id)),
  }, assujettiTva, mode)
  if (!hors.ok) return hors
  return {
    ok: true,
    chiffreDAffaires: hors.chiffreDAffaires,
    soinsRembourses: (debut, fin) => entier.chiffreDAffaires(debut, fin) - hors.chiffreDAffaires(debut, fin),
  }
}
