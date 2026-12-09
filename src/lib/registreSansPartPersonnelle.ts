// ── LE REGISTRE SANS PART PERSONNELLE, EN BASE (PARTNDR-Q1 (A), tranchée le 08/12/2026 : « préparer la garde en base et me la présenter ») ──
// Une part personnelle se retranche d'une CHARGE (les repas, BOI-BNC-BASE-40-60-60, § 170 ; l'usage mixte, BOI-BNC-BASE-40-10,
// § 240) ; un bien inscrit au registre ne compte pas en charge, il s'amortit (conception 64, § 8, point 6). La migration de la part
// (`part_personnelle_des_pieces`, 299) refuse de poser une part sur une pièce du registre ; le geste inverse — inscrire au registre
// une pièce qui porte une part — l'écran seul le refusait avant le clic (`refusCandidate` d'ImmobilisationsTab). Depuis le 09/12/2026,
// la migration `registre_sans_part_personnelle` (la préparée n° 40, appliquée par l'outil sur PARTNDR-migration (A), 308 :
// supabase/schema/20261209124107_registre_sans_part_personnelle.sql) le refuse en base pour tout auteur (23514), et ferme la course
// de 299 — une part posée pendant que la pièce s'inscrit — sous le verrou de la pièce.
// Les mots ci-dessous sont ceux de ses deux déclencheurs ; registreSansPartPersonnelle.test.ts les confronte à son texte, et
// l'essai supabase/essais/registreSansPartPersonnelle.sql rejoue ce que la base en fait.

import { accorderLeGroupe, forme, formeDuGroupe } from './pluriel'

/**
 * Levé avec la migration (308, 09/12/2026), dans le commit qui range son fichier dans supabase/schema/ : la restauration refuse
 * d'avance, avant toute écriture, une sauvegarde dont un bien du registre cite une pièce qui porte une part personnelle — que la
 * base ne réinsère plus. Baissé, rien de tel : l'état que rejoue `refusDesPairesALaRestauration`, qui prend le drapeau en
 * paramètre. L'écran, lui, refuse l'inscription avant le clic dans les deux états, sous les mêmes mots.
 */
export const REGISTRE_SANS_PART_EN_BASE_PREVU = true

/** Le refus d'une inscription au registre : l'écran avant le clic, et la base (le déclencheur du registre, 23514). */
export const MOTIF_D_UNE_CANDIDATE_A_PART_PERSONNELLE =
  'Cette pièce porte une part personnelle : retirez-la dans la fiche de la pièce (« Part non déductible ») avant de l’inscrire au registre.'

/**
 * Le refus d'une restauration, avant la première écriture, sous la migration : les biens de la sauvegarde qui citent une pièce
 * portant une part personnelle — la base les refuserait (la pièce se réinsère avant le bien qui la cite), et la restauration
 * s'arrêterait à eux, le dossier à moitié écrit. Vide quand la migration n'est pas en base, ou quand aucun bien n'en cite.
 * Une sauvegarde d'avant la part (sans la colonne) ne porte aucune pièce à part : elle passe.
 */
export function refusDesPairesALaRestauration(
  contenu: Readonly<Record<string, readonly unknown[] | undefined>>, migrationEnBase: boolean,
): string[] {
  if (!migrationEnBase) return []
  const piecesAPart = new Set<string>()
  for (const ligne of contenu.pieces ?? []) {
    const p = ligne as { id?: unknown; part_personnelle_raison?: unknown } | null
    if (typeof p?.id === 'string' && p.part_personnelle_raison != null) piecesAPart.add(p.id)
  }
  const biens: string[] = []
  for (const ligne of contenu.immobilisations ?? []) {
    const b = ligne as { piece_id?: unknown; libelle?: unknown } | null
    if (typeof b?.piece_id === 'string' && piecesAPart.has(b.piece_id)) biens.push(String(b?.libelle))
  }
  if (biens.length === 0) return []
  const n = biens.length
  return [`La sauvegarde porte ${accorderLeGroupe(n, 'bien[s] du registre qui [cite|citent] une pièce portant une part personnelle')}`
    + ` (${biens.map((b) => `« ${b} »`).join(', ')}) : la base ${formeDuGroupe(n, 'ne [le|les] réinsère plus')} (PARTNDR-Q1). La`
    + ` restauration s’arrêterait à ${forme(n, 'lui', 'eux')}, le dossier à moitié écrit ; elle se refuse donc avant toute écriture.`]
}
