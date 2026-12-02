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
