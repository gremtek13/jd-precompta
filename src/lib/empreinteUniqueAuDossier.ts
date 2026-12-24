// COURSES-BASE-Q1 (A) : UN MÊME FICHIER NE FAIT QU'UNE PIÈCE, OU QU'UN DOCUMENT, PAR DOSSIER — la préparée n° 72
// `empreinte_unique_au_dossier` (supabase/preparees/20261224130000_empreinte_unique_au_dossier.sql), PAS APPLIQUÉE. Le récit :
// HISTORIQUE.md, « 24/12/2026 — COURSES-BASE-Q1 : L'EMPREINTE UNIQUE AU DOSSIER ».
//
// Chaque chemin qui dépose relit l'empreinte juste avant d'écrire (`fichierDejaPresent`, `doublon_au_depot`, les empreintes
// chargées de l'import et de la réception) ; deux sessions au même instant passaient toutes deux cette relecture et faisaient deux
// pièces d'un même fichier. Sous la migration, la base refuse la seconde (23505, au nom de l'une des deux contraintes) : ce
// module la reconnaît, pour que chaque chemin la dise comme sa propre relecture — « déjà présent dans ce dossier » —, le fichier
// qu'il venait de déposer retiré par sa règle d'hier (un refus rendu par la base, le retrait vérifié). Et la restauration refuse,
// avant toute écriture, une sauvegarde qui porte deux lignes d'une même empreinte dans un dossier : prise avant la contrainte,
// elle peut en porter, et la base l'arrêterait au milieu du dossier.
//
// Le drapeau baissé, rien ne change : aucun chemin ne lit le 23505 à ce nom (la base ne le rend pas), et la restauration ne
// refuse rien de plus. Il se lève dans le même commit que la migration, avec ses deux jumelles, `plateforme-agreee` et `receive-email`
// (qui porte une COPIE du bloc ci-dessous ; levée, un 23505 à ce nom y est le doublon que la relecture aurait vu : ni perte ni
// consignation, la réservation achevée), les deux fonctions redéployées.

import { accorder, enumererAuPlus, forme } from './pluriel'

/** La préparée n° 72 en base : baissé tant qu'elle n'est pas appliquée (jumelles : `plateforme-agreee` et `receive-email`, même nom). */
export const EMPREINTE_UNIQUE_AU_DOSSIER_EN_BASE = false

/**
 * Ce que dit un chemin qui n'a pas de phrase à lui pour ce refus (le dépôt du client quand son fichier n'a pas pu être retiré) :
 * la base a vu le même fichier déjà au dossier, que l'écran n'avait pas encore vu.
 */
export const FICHIER_DEJA_AU_DOSSIER = 'ce fichier est déjà au dossier'

// ── DÉBUT COPIE empreinteUniqueAuDossier ─────────────────────────────────────────────────────────────────────────────────
// Copié À L'IDENTIQUE dans receive-email, auto-portée (la reconnaissance du refus de la préparée 72 à la réception par e-mail) ;
// empreinteUniqueAuDossierCopie.test.ts compare la copie à ce bloc, la compile seule et l'exécute contre ce module.
/** Les deux contraintes de la migration, au nom que la base cite dans son refus. */
export const CONTRAINTE_DES_PIECES = 'pieces_empreinte_unique_au_dossier'
export const CONTRAINTE_DES_DOCUMENTS = 'documents_divers_empreinte_unique_au_dossier'

const AU_NOM_D_UNE_CONTRAINTE = new RegExp(`"(${CONTRAINTE_DES_PIECES}|${CONTRAINTE_DES_DOCUMENTS})"`)

/**
 * Le refus que rend la base quand une insertion, ou une mise à jour, heurte l'une des deux contraintes : le code 23505 ET le nom
 * de la contrainte dans son message (« duplicate key value violates unique constraint "…" »), jamais le code seul — une autre
 * clé unique (`pieces_flux_unique`, la clé primaire) dit autre chose. Faux, le drapeau baissé : la base ne le rend pas.
 */
export function estLeDoublonDeLEmpreinte(erreur: unknown, migrationEnBase: boolean): boolean {
  if (!migrationEnBase || erreur === null || typeof erreur !== 'object') return false
  const { code, message } = erreur as { code?: unknown; message?: unknown }
  return code === '23505' && typeof message === 'string' && AU_NOM_D_UNE_CONTRAINTE.test(message)
}
// ── FIN COPIE empreinteUniqueAuDossier ───────────────────────────────────────────────────────────────────────────────────

type Contenu = Readonly<Record<string, readonly unknown[] | undefined>>

/**
 * Le refus d'une restauration, avant la première écriture, sous la migration : deux pièces, ou deux documents, d'un même dossier
 * et d'une même empreinte, que la base ne réinsère plus — sans quoi la restauration s'arrêterait au second, le dossier à moitié
 * écrit. Chaque fichier nommé (son nom, le nombre de ses lignes), de quoi le retrouver dans le dossier d'origine. Une pièce et un
 * document d'une même empreinte passent : la contrainte ne les joint pas. Vide quand la migration n'est pas en base, ou quand
 * aucune empreinte ne se répète.
 */
export function refusDesEmpreintesALaRestauration(contenu: Contenu, migrationEnBase: boolean): string[] {
  if (!migrationEnBase) return []
  const fichiers: string[] = []
  for (const [table, genre] of [['pieces', 'pièce'], ['documents_divers', 'document']] as const) {
    const groupes = new Map<string, { nom: string; n: number }>()
    for (const ligne of contenu[table] ?? []) {
      const lue = (ligne ?? {}) as { dossier_id?: unknown; storage_hash?: unknown; nom_fichier?: unknown }
      if (typeof lue.storage_hash !== 'string') continue
      const cle = `${String(lue.dossier_id)}\u0000${lue.storage_hash}`
      const groupe = groupes.get(cle)
      if (groupe) groupe.n += 1
      else groupes.set(cle, { nom: typeof lue.nom_fichier === 'string' ? lue.nom_fichier : 'sans nom', n: 1 })
    }
    for (const g of groupes.values()) {
      if (g.n > 1) fichiers.push(`« ${g.nom} » (${accorder(g.n, genre)})`)
    }
  }
  if (fichiers.length === 0) return []
  return [`La sauvegarde porte ${accorder(fichiers.length, 'fichier')} en double dans le dossier — deux pièces, ou deux documents,`
    + ` d’une même empreinte — que la base ne réinsère plus (COURSES-BASE-Q1). La restauration s’arrêterait au second, le dossier à`
    + ` moitié écrit ; elle se refuse donc avant toute écriture. ${forme(fichiers.length, 'Fichier', 'Fichiers')} :`
    + ` ${enumererAuPlus(fichiers, 3)}.`]
}
