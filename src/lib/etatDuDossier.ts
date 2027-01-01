// L'ÉTAT DU DOSSIER CHEZ LE CABINET, MONTRÉ AU CLIENT (ligne 51.5, partie C, étape C2 ; MEG3-Q6, « oui ») — la règle et
// les mots, sans lecture (la lecture : lib/etatDuDossierLecture.ts ; la carte : components/CarteEtatDuDossier.tsx).
//
// La base rend, par exercice, une PHASE et, pour un exercice validé, le jour de sa validation et si sa 2035 y est gardée
// (`phase_des_exercices`, supabase/schema/20261107145111_phase_des_exercices.sql) — jamais un montant, un compte, un
// nombre, un libellé ni un nom. Ce module n'en déduit rien de plus : une réponse qu'il ne sait pas lire n'est ni « rien à
// dire » ni une liste, elle se SIGNALE ; et chaque phase se dit avec ce que la base prouve, pas davantage — « enregistrée »,
// jamais « déposée » (la base ne sait rien du dépôt), « en cours » pour ce qui ne se prouve pas.
//
// LE DRAPEAU : levé le 07/11/2026, la migration en production sous la version 20261107145111 (C2-Q1, « l'appliquer telle
// quelle » ; C2-Q2 à Q4 tranchées comme codées : « pièces attendues » jusqu'à la clôture, « enregistrée » seulement, « en
// cours chez ton cabinet »). Baissé, la carte de l'accueil ne lit rien et ne montre rien — l'état d'avant, que
// CarteEtatDuDossier.test.tsx joue encore par un accesseur ; etatDuDossier.test.ts confronte le drapeau à l'export.
import type { ReponseDeLaBase } from './couvertureReleve'
import { anneeDe, formatDate, moisDe } from './format'
import { messageErreur } from './messageErreur'
import { exerciceReclame } from './premiereAnneeTenue'

export const ETAT_DU_DOSSIER_EXPORTE: boolean = true

export type PhaseDUnExercice = 'pieces_attendues' | 'en_revision' | 'en_cours' | 'validee'

export interface EtatDUnExercice {
  annee: number
  phase: PhaseDUnExercice
  /** Le jour de la validation, à Paris (AAAA-MM-JJ) ; nul sauf pour un exercice validé. */
  valideLe: string | null
  /** La 2035 gardée avec l'exercice validé (un dossier en trésorerie) ; faux sinon. */
  declaration2035: boolean
}

export type LectureDeLEtat =
  | { complete: true; exercices: EtatDUnExercice[] }
  | { complete: false; motif: string }

const PHASES = new Set<string>(['pieces_attendues', 'en_revision', 'en_cours', 'validee'])
const CLES = ['annee', 'declaration_2035', 'phase', 'valide_le']

function estUnJourCivil(valeur: unknown): valeur is string {
  if (typeof valeur !== 'string') return false
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valeur)
  if (!m) return false
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3])
}

/**
 * Les exercices rendus par `phase_des_exercices`, chacun `{ annee, phase, valide_le, declaration_2035 }`, du plus récent
 * au plus ancien. Toute autre forme rend `null` : une clé de plus (la base ne doit rien rendre d'autre), une phase
 * inconnue, une date sur un exercice non validé ou une 2035 hors d'un exercice validé, deux fois la même année, un ordre
 * qui n'est pas celui de la base.
 */
export function exercicesDeLaBase(rendu: unknown): EtatDUnExercice[] | null {
  if (!Array.isArray(rendu)) return null
  const exercices: EtatDUnExercice[] = []
  for (const element of rendu) {
    if (element === null || typeof element !== 'object' || Array.isArray(element)) return null
    const ligne = element as Record<string, unknown>
    if (Object.keys(ligne).sort().join(',') !== CLES.join(',')) return null
    const { annee, phase, valide_le: valideLe, declaration_2035: declaration2035 } = ligne
    if (typeof annee !== 'number' || !Number.isInteger(annee) || annee < 2000 || annee > 2100) return null
    if (typeof phase !== 'string' || !PHASES.has(phase)) return null
    if (typeof declaration2035 !== 'boolean') return null
    if (phase === 'validee' ? !estUnJourCivil(valideLe) : valideLe !== null || declaration2035) return null
    const precedent = exercices[exercices.length - 1]
    if (precedent && precedent.annee <= annee) return null
    exercices.push({ annee, phase: phase as PhaseDUnExercice, valideLe: valideLe as string | null, declaration2035 })
  }
  return exercices
}

/** La réponse de la base à `phase_des_exercices` : un refus ou une valeur illisible se SIGNALENT, sans exercice. */
export function lectureDeLEtat(reponse: ReponseDeLaBase): LectureDeLEtat {
  if (reponse.error) return { complete: false, motif: `lecture refusée : ${messageErreur(reponse.error, 'raison inconnue')}` }
  const exercices = exercicesDeLaBase(reponse.data)
  if (!exercices) return { complete: false, motif: 'réponse illisible' }
  return { complete: true, exercices }
}

/**
 * La lecture telle que l'écran la fait : `lireLEtatDuDossier(supabase.rpc('phase_des_exercices', { p_dossier_id }))`. La
 * requête est ATTENDUE ici et son erreur lue ; une requête qui lève tombe du côté signalé — la promesse ne rejette jamais.
 */
export async function lireLEtatDuDossier(requete: PromiseLike<ReponseDeLaBase>): Promise<LectureDeLEtat> {
  try {
    return lectureDeLEtat(await requete)
  } catch (erreur) {
    return { complete: false, motif: `lecture impossible : ${messageErreur(erreur, 'raison inconnue')}` }
  }
}

// ── Les mots du client ─────────────────────────────────────────────────────────
// Tutoiement, aucun onglet, rien du travail du cabinet au-delà de la phase (espaceVentes.ts, `MOTS_DU_CABINET`).

export const TITRE_DE_LA_CARTE = 'Ton dossier chez ton cabinet'
export const SI_LA_LECTURE_MANQUE = 'L’état de ton dossier n’a pas pu être lu. Recharge la page dans un moment.'

/** La phrase d'un exercice : ce que la base prouve de sa phase, et rien de plus. */
export function phraseDeLExercice(e: EtatDUnExercice): string {
  switch (e.phase) {
    case 'pieces_attendues':
      // L'année nommée : « de cette année », lu en décembre 2026 sous « Exercice 2025 », désignait 2026 (parcours du 04/12/2026).
      return `Ton cabinet attend encore tes pièces de ${e.annee}.`
    case 'en_revision':
      return 'Ton cabinet révise tes comptes.'
    case 'en_cours':
      return 'En cours chez ton cabinet.'
    case 'validee':
      return `Comptes validés le ${formatDate(e.valideLe)}${e.declaration2035 ? ', ta 2035 est enregistrée' : ''}.`
  }
}

/** La pastille d'un exercice : en attente de toi, en cours chez le cabinet, ou fait. */
export function statutDeLExercice(e: EtatDUnExercice): 'warning' | 'neutral' | 'ok' {
  return e.phase === 'pieces_attendues' ? 'warning' : e.phase === 'validee' ? 'ok' : 'neutral'
}

// L'EXERCICE QUI COMMENCE, EN JANVIER (parcours du praticien rejoué au 01/01 et au 15/01/2027, 19/12/2026). La base rend « pièces
// attendues » pour l'exercice de l'année dès son premier jour : la carte disait « Ton cabinet attend encore tes pièces de 2027 »,
// pastille orange, au-dessus de tuiles qui disaient « Relevés 2027 — rien à envoyer encore » — l'accueil réclamait et ne
// réclamait pas la même année. La règle de JANV-Q4 (décision du cabinet du 19/12/2026, `piecesEtAppelsReclames`) : rien de
// l'année qui commence ne se réclame tant qu'aucun de ses mois n'est fini, soit jusqu'au 31 janvier inclus, jour de Paris. La
// carte la suit, pour cet exercice-là seul ; dès le 1er février, ou pour toute autre année, la phrase et la pastille d'hier.
// La phase lue n'est pas changée : seule sa lecture en janvier.

/** L'exercice de l'année du jour (AAAA-MM-JJ, Paris), pièces attendues, en janvier : aucun mois n'en est encore fini. */
export function exerciceQuiCommence(e: EtatDUnExercice, jour: string): boolean {
  return e.phase === 'pieces_attendues' && e.annee === anneeDe(jour) && moisDe(jour) === 1
}

/** La phrase d'un exercice telle que la carte la dit au jour donné. */
export function phraseDeLExerciceAuJour(e: EtatDUnExercice, jour: string): string {
  return exerciceQuiCommence(e, jour) ? `Aucun mois de ${e.annee} n’est encore fini : rien à envoyer avant février.` : phraseDeLExercice(e)
}

/** La pastille d'un exercice au jour donné : neutre pour l'exercice qui commence, rien n'en étant encore attendu. */
export function statutDeLExerciceAuJour(e: EtatDUnExercice, jour: string): 'warning' | 'neutral' | 'ok' {
  return exerciceQuiCommence(e, jour) ? 'neutral' : statutDeLExercice(e)
}

// LA PREMIÈRE ANNÉE TENUE (etat-du-dossier#1, 01/01/2027). La base rend toujours l'année du jour et la précédente, sans lire
// `dossiers.premiere_annee_tenue` : un praticien dont le cabinet tient le dossier depuis 2027 lisait « Ton cabinet attend encore
// tes pièces de 2026 », pastille orange, au-dessus de tuiles qui, elles, suivent la première année tenue et ne réclament rien de
// 2026. La règle de NEUF3Q3-Q1 (A) (décision du cabinet du 03/12/2026, « les écrans du client suivent la première année tenue ») :
// la carte ne montre pas un exercice « pièces attendues » d'avant elle. Elle ne fait que retirer une demande : un exercice validé,
// en révision ou en cours reste montré ; une première année non dite (nulle : colonne non lue, lecture ratée, autre société) montre
// tout, comme hier — le sens sûr. La phase lue n'est pas changée.

/** Les exercices que la carte montre, dans l'ordre de la base : sans un exercice « pièces attendues » d'avant la première année. */
export function exercicesMontres(exercices: readonly EtatDUnExercice[], premiereAnneeTenue: number | null): EtatDUnExercice[] {
  return exercices.filter((e) => e.phase !== 'pieces_attendues' || exerciceReclame(e.annee, premiereAnneeTenue))
}

/** Plus aucun exercice à montrer (une première année à venir, posée en décembre) : jamais une liste vide, la phrase qui la nomme. */
export function phraseSansExerciceMontre(premiereAnneeTenue: number): string {
  return `Ton cabinet tient ton dossier à partir de ${premiereAnneeTenue} : rien à lui envoyer pour l’instant.`
}
