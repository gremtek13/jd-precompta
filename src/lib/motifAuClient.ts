// LE MOTIF D'UN ÉCHEC DIT AU PRATICIEN (PRAT-Q1, étendu le 02/12/2026 aux lectures par fonction, PRAT2) : la phrase de l'écran dit
// ce que le refus empêche ; le message brut de la base (« permission denied for function droits_sur_le_dossier ») ne vit que dans
// l'infobulle, comme `BandeauLecturePartielle` sous `technique={false}`. Les lectures du client composent leur motif sur une forme
// fixe — « ton accès à ta banque n’a pas pu être vérifié (<message de la base>) » — : le message technique est la parenthèse qui
// FINIT le motif. Un motif sans parenthèse finale est une phrase entière, rendue telle quelle, sans infobulle.

import { messageErreur } from './messageErreur'

export type MotifAuClient = { phrase: string; technique: string | null }

/**
 * Le motif d'une lecture ratée, sur la forme que `scinderLeMotif` défait : la phrase du praticien, puis le message de la base entre
 * parenthèses — jamais le message seul, qui deviendrait la phrase (PRAT2 : « Tes factures ne s’affichent pas : permission denied… »).
 * Une erreur sans message laisse la phrase seule.
 */
export function motifDeLaLecture(phrase: string, erreur: unknown): string {
  const message = messageErreur(erreur, '')
  return message === '' ? phrase : `${phrase} (${message})`
}

/** La phrase d'un motif, et son message technique (la parenthèse finale), pour l'infobulle. */
export function scinderLeMotif(motif: string): MotifAuClient {
  const forme = /^([\s\S]*?) \(([\s\S]*)\)$/.exec(motif)
  if (forme === null || forme[1].trim() === '') return { phrase: motif, technique: null }
  return { phrase: forme[1], technique: forme[2] }
}

/**
 * Ce qu'un écran des ventes, qui sert les deux espaces, dit d'un motif de `motifDeLaLecture` (PRAT3-Q1, 02/12/2026) : au cabinet,
 * le motif entier, la phrase d'abord, le message de la base entre parenthèses ; au client, la phrase seule, le message en
 * infobulle (PRAT-Q1). Le texte finit par un point : le motif se compose sans lui, sinon la parenthèse ne le finirait plus.
 */
export function motifSelonLEspace(espace: 'cabinet' | 'client', motif: string): { texte: string; infobulle: string | undefined } {
  if (espace === 'cabinet') return { texte: `${motif}.`, infobulle: undefined }
  const { phrase, technique } = scinderLeMotif(motif)
  return { texte: `${phrase}.`, infobulle: technique ?? undefined }
}
