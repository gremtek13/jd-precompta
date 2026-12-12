import { dateCivileValide } from './exportParPeriode'
import { formatDate } from './format'
import { accorder } from './pluriel'
import { lignesQuiPartent } from './profilsDExport'
import { LOGICIELS_DES_REGLAGES } from './reglagesDExport'
import type { ExportVersUnLogiciel } from './types'

// LE JOURNAL DES EXPORTS VERS UN LOGICIEL COMPTABLE (EXP-Q3 (A), tranchée par le cabinet : « une période choisie, avec un
// journal des exports qui avertit » ; la conception : docs/conceptions/57-exports-vers-les-logiciels-comptables.md, § 11, le
// troisième temps). Un fichier importé deux fois double les écritures dans le logiciel de l'expert-comptable, qui ne détecte
// pas les doublons ; une écriture changée après son export n'y change pas. Le journal note chaque export parti — le logiciel,
// la période, ses nombres, l'empreinte du fichier et celle des lignes du FEC de la période —, et l'écran en tire, AVANT le
// clic, deux attentions qui ne bloquent rien : « déjà exportée le … par … » pour une période qui recoupe un export noté du
// même logiciel (un jour commun suffit), et « une écriture de cette période a changé depuis » quand les lignes du FEC
// d'aujourd'hui, sur les jours de l'export noté, n'ont plus son empreinte.
//
// L'EMPREINTE DES LIGNES (EXPPER-Q3 (A), tranchée par le cabinet le 04/12/2026 : une empreinte de la période, jamais une par
// écriture) : le SHA-256 des lignes du FEC
// RÉGLEMENTAIRE — celui que « Exporter FEC » télécharge, avant tout remplacement de caractère et indépendant des réglages du
// profil — dont EcritureDate tombe dans la période, celles du journal des à-nouveaux écartées comme l'export les écarte
// (`lignesQuiPartent`), en-tête exclu, chacune sans les quatre colonnes qui changent sans que l'écriture change
// (`COLONNES_HORS_DE_L_EMPREINTE`), puis triées et jointes par un saut de ligne. Le tri rend l'empreinte indifférente à l'ordre
// du fichier (par journal), et les colonnes écartées lui évitent de crier au changement après une validation (ValidDate), un
// lettrage (EcritureLet, DateLet) ou une écriture ajoutée AVANT la période (EcritureNum : ce décalage-là, l'écran le dit déjà
// par `phraseDesNumeros`). L'empreinte du fichier, elle, est le SHA-256 des octets du fichier d'écritures parti, seul ou dans
// l'archive : la trace de ce qui est sorti, que rien ne compare encore.
//
// La base (migration `exports_vers_un_logiciel`, en production depuis le 07/12/2026, 298, par l'outil, EXPJ-migration (A) :
// supabase/schema/20261207140015_exports_vers_un_logiciel.sql) tient la table, la fonction qui note — le cabinet du dossier
// seul, `admin_du_dossier`, l'auteur et l'instant posés par elle — et la garde : un export noté ne se réécrit pas et ne part
// qu'avec son dossier. Ce module redit ses refus sous leurs mots (`REFUS_DE_LA_BASE`), confrontés au texte de la migration par
// journalDesExports.test.ts. Pur : la lecture et l'écriture vivent dans lib/journalDesExportsLecture.ts.

/**
 * Le drapeau de la migration, LEVÉ le 07/12/2026 avec elle (298, son fichier rangé dans l'export) : le journal se lit à
 * l'ouverture, ses attentions se disent avant le clic, chaque export parti se note après le téléchargement, et la table est au
 * plan de sauvegarde. Baissé — l'état d'avant, gardé éprouvé tant que son code existe —, l'écran de l'export est celui d'hier (il
 * dit que l'application ne garde pas la trace des périodes exportées), rien ne se lit ni ne s'écrit, et la table n'est pas au
 * plan. Un retour de la migration commence par le baisser.
 */
export const JOURNAL_DES_EXPORTS_PREVU: boolean = true

/** Les tables de la migration, au plan de sauvegarde derrière le drapeau (lib/sauvegarde.ts). */
export const TABLES_DU_JOURNAL_DES_EXPORTS = ['exports_vers_un_logiciel'] as const

/** Les colonnes que l'écran lit, énumérées (aucune n'est un texte libre) ; un seul littéral. */
export const COLONNES_DU_JOURNAL_DES_EXPORTS = 'id, dossier_id, logiciel, annee, du, au, sans_a_nouveaux, nb_ecritures, nb_lignes, empreinte_du_fichier, empreinte_des_lignes, exporte_par, exporte_le'

/** Les refus de `noter_export_vers_un_logiciel` et de sa garde, sous les mots de la base, dans son ordre. */
export const REFUS_DE_LA_BASE = {
  acces: 'Accès refusé à ce dossier.',
  logiciel: 'Ce logiciel n’a pas de profil d’export dans l’application.',
  annee: 'L’année de l’exercice exporté va de 2000 à 2100.',
  periode: 'La période exportée va d’un jour à un autre de l’exercice de son année, et dit si les à-nouveaux en sont écartés.',
  nombres: 'Un export porte au moins une écriture, et au moins autant de lignes que d’écritures.',
  empreintes: 'Les empreintes d’un export sont deux SHA-256 en hexadécimal minuscule.',
  garde: 'Le journal des exports ne s’écrit que par noter_export_vers_un_logiciel.',
  reecrit: 'Un export noté ne se réécrit pas.',
  part: 'Un export noté ne part qu’avec son dossier.',
} as const

/**
 * Les logiciels dont un export se note : ceux de `logiciels_d_export()`, la liste fermée de la base que les réglages gardés
 * redisent déjà (`LOGICIELS_DES_REGLAGES`, une seule source) — les profils de l'application, ACD seul. Quadra et le TRA, que la
 * base ne connaît pas, ne se notent pas (leurs drapeaux sont baissés).
 */
export const LOGICIELS_DU_JOURNAL: readonly string[] = LOGICIELS_DES_REGLAGES

/** Les bornes de la base : l'année d'un exercice, le nombre d'écritures et de lignes (des bornes techniques). */
export const ANNEE_MIN = 2000
export const ANNEE_MAX = 2100
export const ECRITURES_MAX = 10_000_000
export const LIGNES_MAX = 100_000_000

/** Un SHA-256 tel que la base le garde : 64 chiffres hexadécimaux minuscules. */
export const SHA256_HEX = /^[0-9a-f]{64}$/

/**
 * Les colonnes du FEC qui changent sans que l'écriture change, hors de l'empreinte des lignes : le numéro (une écriture ajoutée
 * avant d'autres les renumérote), la date de validation (elle devient celle de la validation de l'exercice), le lettrage (l'état
 * du jour de l'export, qu'un règlement postérieur complète).
 */
export const COLONNES_HORS_DE_L_EMPREINTE = ['EcritureNum', 'ValidDate', 'EcritureLet', 'DateLet'] as const

/** La période d'un export : ses bornes (AAAA-MM-JJ, comprises) et l'écart des à-nouveaux. */
export interface PeriodeDUnExport { du: string; au: string; sansANouveaux: boolean }

/**
 * Les lignes du FEC réglementaire que retient l'empreinte d'une période : celles dont EcritureDate tombe dans [du, au], d'un
 * journal qui part, chacune sans les colonnes de `COLONNES_HORS_DE_L_EMPREINTE`, triées. Nul si le FEC ne se relit pas — son
 * en-tête sans une colonne attendue, une ligne qui n'a pas autant de champs que lui : alors rien ne se compare, rien ne se note.
 */
export function lignesDeLEmpreinte(fec: string, periode: PeriodeDUnExport): string[] | null {
  const lignes = fec.split('\r\n')
  if (lignes.at(-1) === '') lignes.pop()
  const entete = (lignes[0] ?? '').split('\t')
  const iDate = entete.indexOf('EcritureDate')
  const iJournal = entete.indexOf('JournalCode')
  const exclues = COLONNES_HORS_DE_L_EMPREINTE.map((c) => entete.indexOf(c))
  if (iDate < 0 || iJournal < 0 || exclues.some((i) => i < 0)) return null
  const du = periode.du.replaceAll('-', '')
  const au = periode.au.replaceAll('-', '')
  const partent = lignesQuiPartent(periode.sansANouveaux)
  const retenues: string[] = []
  for (const ligne of lignes.slice(1)) {
    const champs = ligne.split('\t')
    if (champs.length !== entete.length) return null
    const date = champs[iDate]
    if (date < du || date > au || !partent(champs[iJournal])) continue
    retenues.push(champs.filter((_, i) => !exclues.includes(i)).join('\t'))
  }
  return retenues.sort()
}

/** Le SHA-256 d'octets, en hexadécimal minuscule. */
export async function sha256Hex(octets: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', octets as Uint8Array<ArrayBuffer>)
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** L'empreinte des lignes d'une période (plus haut), ou nul si le FEC ne se relit pas. */
export async function empreinteDesLignes(fec: string, periode: PeriodeDUnExport): Promise<string | null> {
  const lignes = lignesDeLEmpreinte(fec, periode)
  return lignes === null ? null : sha256Hex(new TextEncoder().encode(lignes.join('\n')))
}

/** Ce qui se note d'un export parti : ce que `noter_export_vers_un_logiciel` reçoit, hors du dossier. */
export interface NoteDUnExport {
  logiciel: string
  annee: number
  du: string
  au: string
  sansANouveaux: boolean
  nbEcritures: number
  nbLignes: number
  empreinteDuFichier: string
  empreinteDesLignes: string
}

/**
 * Le refus de la base pour une note, dans l'ordre de la fonction et sous ses mots ; nul si elle passe. L'accès, la base seule
 * le juge. Une note que l'application compose ne devrait jamais se refuser : un refus dit un défaut, et l'export reste parti.
 */
export function refusDeLaNote(note: NoteDUnExport): string | null {
  if (!LOGICIELS_DU_JOURNAL.includes(note.logiciel)) return REFUS_DE_LA_BASE.logiciel
  if (!Number.isInteger(note.annee) || note.annee < ANNEE_MIN || note.annee > ANNEE_MAX) return REFUS_DE_LA_BASE.annee
  if (!dateCivileValide(note.du) || !dateCivileValide(note.au) || note.du > note.au
    || note.du < `${note.annee - 2}-01-01` || note.au > `${note.annee}-12-31`) return REFUS_DE_LA_BASE.periode
  if (!Number.isInteger(note.nbEcritures) || !Number.isInteger(note.nbLignes) || note.nbEcritures < 1
    || note.nbEcritures > ECRITURES_MAX || note.nbLignes < note.nbEcritures || note.nbLignes > LIGNES_MAX) return REFUS_DE_LA_BASE.nombres
  if (!SHA256_HEX.test(note.empreinteDuFichier) || !SHA256_HEX.test(note.empreinteDesLignes)) return REFUS_DE_LA_BASE.empreintes
  return null
}

/**
 * La note d'un export parti, composée APRÈS le téléchargement : l'année de l'exercice (celle de son dernier jour), la période,
 * l'écart des à-nouveaux, les nombres du fichier, l'empreinte de ses octets, celle des lignes du FEC réglementaire de la période.
 * Ou le motif qui l'empêche, sous les mots de la base quand c'est elle qui refuserait.
 */
export async function noteDeLExport(e: {
  logiciel: string
  exercice: { debut: string; fin: string }
  periode: PeriodeDUnExport
  ecritures: number
  lignes: number
  octets: Uint8Array
  fecReglementaire: string
}): Promise<{ ok: true; note: NoteDUnExport } | { ok: false; motif: string }> {
  const lignes = await empreinteDesLignes(e.fecReglementaire, e.periode)
  if (lignes === null) return { ok: false, motif: 'le FEC de l’exercice ne se relit pas : l’empreinte de ses lignes ne se calcule pas' }
  const note: NoteDUnExport = {
    logiciel: e.logiciel, annee: Number(e.exercice.fin.slice(0, 4)), du: e.periode.du, au: e.periode.au,
    sansANouveaux: e.periode.sansANouveaux, nbEcritures: e.ecritures, nbLignes: e.lignes,
    empreinteDuFichier: await sha256Hex(e.octets), empreinteDesLignes: lignes,
  }
  const refus = refusDeLaNote(note)
  return refus === null ? { ok: true, note } : { ok: false, motif: refus }
}

/** Le journal d'un dossier pour un logiciel, lu en entier sur l'exercice ; ou illisible, avec son motif. */
export type LectureDuJournal =
  | { etat: 'lu'; dossierId: string; logiciel: string; exports: readonly ExportVersUnLogiciel[]; equipe: ReadonlyMap<string, string> }
  | { etat: 'illisible'; dossierId: string; logiciel: string; motif: string }

const DATE = /^\d{4}-\d{2}-\d{2}$/

/** Une ligne rendue a-t-elle la forme que la base lui donne ? Une autre ne se juge pas : le journal entier devient illisible. */
export function exportNoteLisible(l: ExportVersUnLogiciel): boolean {
  const entier = (n: unknown) => typeof n === 'number' && Number.isInteger(n)
  return typeof l.id === 'string' && typeof l.dossier_id === 'string' && typeof l.logiciel === 'string' && entier(l.annee)
    && typeof l.du === 'string' && DATE.test(l.du) && typeof l.au === 'string' && DATE.test(l.au) && l.du <= l.au
    && typeof l.sans_a_nouveaux === 'boolean' && entier(l.nb_ecritures) && entier(l.nb_lignes)
    && typeof l.empreinte_du_fichier === 'string' && SHA256_HEX.test(l.empreinte_du_fichier)
    && typeof l.empreinte_des_lignes === 'string' && SHA256_HEX.test(l.empreinte_des_lignes)
    && typeof l.exporte_par === 'string' && typeof l.exporte_le === 'string' && !Number.isNaN(Date.parse(l.exporte_le))
}

/** Les exports notés qui recoupent [du, au] d'un jour au moins, du plus récent au plus ancien. */
export function exportsQuiRecoupent(
  exports: readonly ExportVersUnLogiciel[], periode: { du: string; au: string },
): ExportVersUnLogiciel[] {
  return exports.filter((e) => e.du <= periode.au && e.au >= periode.du)
    .sort((a, b) => Date.parse(b.exporte_le) - Date.parse(a.exporte_le) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0))
}

/**
 * Qui a exporté, pour qui regarde : « vous » ; l'adresse d'un autre compte quand SA session la lit dans l'équipe du cabinet ;
 * sinon « le cabinet » — un membre parti aussi. Aucun identifiant ne se montre (la règle de `quiARegle`,
 * lib/hausseDuChiffreDAffaires.ts).
 */
export function quiAExporte(auteur: string, utilisateur: string | null, equipe: ReadonlyMap<string, string>): string {
  if (utilisateur !== null && auteur.toLowerCase() === utilisateur.toLowerCase()) return 'vous'
  return equipe.get(auteur) ?? 'le cabinet'
}

/** « Déjà exportée le … par … » : l'export noté, ses bornes s'il n'a pas celles de la période choisie, ses nombres. */
export function phraseDejaExportee(
  e: ExportVersUnLogiciel, periode: { du: string; au: string }, utilisateur: string | null, equipe: ReadonlyMap<string, string>,
): string {
  const memes = e.du === periode.du && e.au === periode.au
  const quoi = memes ? 'cette période même' : `la période du ${formatDate(e.du)} au ${formatDate(e.au)}, qui recoupe celle-ci`
  return `Déjà exportée le ${formatDate(e.exporte_le)} par ${quiAExporte(e.exporte_par, utilisateur, equipe)} : ${quoi} `
    + `(${accorder(e.nb_ecritures, 'écriture')}, ${accorder(e.nb_lignes, 'ligne')}${e.sans_a_nouveaux ? ', sans les à-nouveaux' : ''}).`
}

/** Les empreintes des lignes d'aujourd'hui, par export noté (nulle : le FEC ne se relit pas) ; nul tant qu'elles se calculent. */
export type EmpreintesDuJour = ReadonlyMap<string, string | null>

/** Ce que les lignes d'aujourd'hui disent d'un export noté, comparées à son empreinte. */
export function phraseDuChangement(e: ExportVersUnLogiciel, empreintes: EmpreintesDuJour | null): string {
  if (empreintes === null || !empreintes.has(e.id)) return 'Les écritures d’aujourd’hui se comparent à cet export…'
  const aujourdhui = empreintes.get(e.id)
  if (aujourdhui === null || aujourdhui === undefined) {
    return 'Ce qui a changé depuis ne se dit pas : le FEC d’aujourd’hui ne se relit pas.'
  }
  return aujourdhui === e.empreinte_des_lignes
    ? 'Aucune écriture de cette période n’a changé depuis.'
    : 'Une écriture de cette période a changé depuis : le logiciel ne la porte pas telle qu’elle est aujourd’hui.'
}

/** Un motif entre parenthèses, sans son point final (les refus de la base en portent un). */
function entreParentheses(motif: string): string {
  return `(${motif.trim().replace(/[.\s]+$/, '')})`
}

/**
 * Les attentions du journal pour la période choisie, dites avant le clic, jamais un refus : la lecture ratée (rien n'est dit),
 * aucun export noté qui la recoupe (le vide, d'un journal lu en entier), ou, pour chaque export noté qui la recoupe, du plus
 * récent au plus ancien, « déjà exportée le … par … » et ce que les lignes d'aujourd'hui en disent.
 */
export function attentionsDuJournal(
  journal: LectureDuJournal, periode: { du: string; au: string }, empreintes: EmpreintesDuJour | null, utilisateur: string | null,
): { cle: string; texte: string; attention: boolean }[] {
  if (journal.etat === 'illisible') {
    return [{
      cle: 'illisible', attention: true,
      texte: `Le journal des exports n’a pas pu se lire ${entreParentheses(journal.motif)} : rien n’est dit des périodes déjà exportées.`,
    }]
  }
  const recoupent = exportsQuiRecoupent(journal.exports, periode)
  if (recoupent.length === 0) {
    return [{ cle: 'aucun', attention: false, texte: 'Aucun export de cette période n’est noté dans le journal du dossier.' }]
  }
  return recoupent.map((e) => ({
    cle: e.id, attention: true,
    texte: `${phraseDejaExportee(e, periode, utilisateur, journal.equipe)} ${phraseDuChangement(e, empreintes)}`,
  }))
}

/** Ce que l'écran ajoute au bilan d'un export noté. */
export const EXPORT_NOTE = 'L’export est noté dans le journal du dossier.'

/**
 * Ce que l'écran dit d'un export parti dont la note est restée sans réponse (connexion coupée, relecture adverse du 12/12/2026) :
 * la base a pu l'écrire, la réponse seule s'est perdue — ni « noté », ni « n'a pas pu se noter ». Le journal se relit.
 */
export const EXPORT_PEUT_ETRE_NOTE =
  'Le fichier est parti, mais la connexion à internet s’est coupée avant la réponse de la note : l’export est peut-être noté. Le journal relu une fois le réseau revenu le dira.'

/** Ce que l'écran dit d'un export parti qui n'a pas pu se noter : le fichier est parti, rien ne se défait. */
export function phraseDeLExportNonNote(motif: string): string {
  return `Le fichier est parti, mais l’export n’a pas pu se noter ${entreParentheses(motif)} : le journal ne le dira pas au prochain export.`
}
