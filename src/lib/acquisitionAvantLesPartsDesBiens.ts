import { anneeDe } from './format'
// Le type seul : ce module reste PUR (ni la base, ni le réseau, ni l'horloge) ; l'import d'un type s'efface à la compilation.
import type { PartsProfessionnellesDesBiens } from './partProfessionnelleDesBiens'

// LA DATE D'ACQUISITION D'UN BIEN NE PASSE PAS APRÈS SES PARTS PROFESSIONNELLES (conception 71 ; MIXTE5-Q1 (A), tranchée le
// 24/12/2026 ; la préparée 73, supabase/preparees/20261224140000_acquisition_avant_les_parts_des_biens.sql, qui s'applique après la
// 65). La règle de sa garde, redite pour la fiche d'un bien du registre (onglet Immobilisations, « Modifier »), qui la dit AVANT le
// clic : une date d'acquisition changée dont l'année suit une année où le bien porte une part se refuse, la plus ancienne année en
// cause nommée, aux mots de la base (acquisitionAvantLesPartsDesBiens.test.ts les confronte au texte de la préparée) ; l'année même
// de la date nouvelle garde sa part. Une date redite à l'identique n'est pas jugée (le WHEN du déclencheur). La mise en service ne
// l'est pas non plus : la 65 ne la lit pas.
//
// Derrière le drapeau de la 65, `PART_PROFESSIONNELLE_DES_BIENS_PREVUE`, baissé : la fiche passe les parts que l'onglet donne déjà
// aux moteurs (`partsProfessionnellesPourLesMoteurs`) — leur absence, le drapeau baissé, et rien ne se dit (la fiche d'hier) ; levé,
// les lignes du dossier lues en entier, ou nulles (une lecture partielle, ratée, d'un autre dossier) : la date ne change pas, faute
// de pouvoir dire ce que la base répondrait — le côté fermé, que la relecture de la page lève.

/** Le refus de la base, ses mots (`%` : la plus ancienne année en cause). */
export const REFUS_DE_L_ACQUISITION_APRES_UNE_PART =
  "Ce bien porte une part professionnelle en %, une année qui précède cette date d'acquisition : retirez les parts des années d'avant l'acquisition avant de changer sa date."

/** Ce que la fiche dit quand elle ne peut pas juger : les parts ne sont pas lues en entier. */
export const MOTIF_DE_LA_DATE_SANS_LES_PARTS =
  'Les parts professionnelles des biens n’ont pas été lues en entier : la date d’acquisition de ce bien ne se change pas sans elles. Rechargez la page.'

/** Ce que la base refuserait du changement de la date d'acquisition du bien `bienId`, de `ancienneDate` à `nouvelleDate` (des dates
 *  civiles AAAA-MM-JJ), sinon nul. `parts` : celles que l'onglet passe aux moteurs (nulles, non lues en entier). */
export function refusDeLaDateDAcquisition(
  bienId: string, ancienneDate: string, nouvelleDate: string, parts: PartsProfessionnellesDesBiens | null,
): string | null {
  if (nouvelleDate === ancienneDate) return null
  if (parts === null) return MOTIF_DE_LA_DATE_SANS_LES_PARTS
  if (parts.etat === 'absentes') return null
  const annee = anneeDe(nouvelleDate)
  const enCause = parts.parts.filter((p) => p.immobilisation_id === bienId && p.annee < annee).map((p) => p.annee)
  return enCause.length === 0 ? null : REFUS_DE_L_ACQUISITION_APRES_UNE_PART.replace('%', String(Math.min(...enCause)))
}
