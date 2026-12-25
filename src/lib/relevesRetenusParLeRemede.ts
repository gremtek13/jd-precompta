// LE RELEVÉ QUI NE TIENT PLUS NE RETIENT LA VALIDATION QUE LÀ OÙ L'ÉCRAN LE RÉPARE (VALID-RELEVE-Q2, la réponse (A) recommandée au
// cabinet le 24/12/2026, tranchée le 25/12/2026 : `RELEVE_QUI_NE_TIENT_PLUS_BLOQUANT_PREVU` LEVÉ). VALID-RELEVE-Q1 (19/12/2026) veut
// qu'un relevé de l'exercice qui ne tient plus depuis son import en retienne la validation ; la relecture adverse du 24/12/2026 a
// établi que le remède de REL-BQ1-Q10 (lib/remedeDuReleve.ts) n'offre pas de geste pour tout relevé qui ne tient plus (un doublon
// d'un fichier du même nom, un mouvement importé avant sans jumeau prouvé, un mouvement de la connexion bancaire, un mouvement que
// des écritures ou un échange de précisions citent, un doublon daté d'un exercice validé). Levé tel quel, le préalable aurait
// retenu ces exercices sans aucun geste à l'écran.
//
// LA RÈGLE (A). Un relevé ne retient la validation que si la carte « Un relevé ne tient plus depuis son import » offre au moins un
// « Retirer ce mouvement » : le MÊME calcul que la carte (`mouvementsEnTrop`, puis `offreUnRetrait`, que la carte lit aussi pour
// son bouton) — jamais une règle recopiée. Les autres restent une attention, un avertissement de la validation qui dit pourquoi
// aucun geste n'est offert, aux mots de la carte (son refus, ou « rien ne se retire d'ici »).
//
// CE QUI CITE LES MOUVEMENTS (`CitationsDesMouvements`, lib/remedeDuReleveLecture.ts, `lireLesCitations`) : la carte les lit avant
// d'offrir un geste. Nulles (pas lues, ou lues en partie) et un mouvement dont le retrait n'attend plus qu'elles, on ne sait pas
// si la carte offrira un retrait : le relevé retient, du côté fermé (`citations_illisibles`), et la phrase dit la relecture. Un
// relevé dont chaque mouvement est retenu AVANT ses citations (validé, d'un autre relevé, rapproché, de la connexion) se juge sans
// elles : les citations n'ajoutent que des refus.
//
// Module PUR. L'écart de la banque au relevé du 31/12 (`banque-au-releve-retenue`) n'est pas ici, et ne change pas.

import type { ControleARelire } from './couvertureRelue'
import type { LectureDesComptes } from './importParCompte'
import { accorder } from './pluriel'
import { releveParCompte } from './releveParCompte'
import {
  mouvementsEnTrop, phraseDuMouvementEnTrop, phraseSansMouvementEnTrop, refusDesCitations,
  type AutreReleveDuRemede, type CitationsDesMouvements, type ControleDuRemede, type MouvementDuRemede, type MouvementEnTrop,
  type RemedeDUnReleve,
} from './remedeDuReleve'
import { phraseDuReleveQuiNeTientPlus, relevesQuiNeTiennentPlus, type ReleveQuiNeTientPlus } from './relevesQuiNeTiennentPlus'

/** Le retrait de ce mouvement s'offre dans la carte (son bouton « Retirer ce mouvement »). */
export const retraitOffert = (m: MouvementEnTrop): boolean => m.refus === null

/** La carte offre au moins un retrait pour ce relevé. */
export const offreUnRetrait = (remede: RemedeDUnReleve): boolean => remede.mouvements.some(retraitOffert)

/** Le refus d'un mouvement dont les citations n'ont pas été lues en entier (celui de la carte). */
const REFUS_SANS_CITATIONS = refusDesCitations('', null) as string

/** Ce que l'écran peut faire d'un relevé qui ne tient plus : le réparer d'un retrait (il retient), ou rien (une attention). */
export type JugementDUnReleve<M extends MouvementDuRemede = MouvementDuRemede, C extends ControleDuRemede = ControleDuRemede> =
  | { etat: 'retenu'; remede: RemedeDUnReleve<M, C> }
  | { etat: 'citations_illisibles'; remede: RemedeDUnReleve<M, C> }
  | { etat: 'sans_geste'; remede: RemedeDUnReleve<M, C> }

/** Ce que la carte reçoit, et le préalable avec elle : le relevé du dossier et ses contrôles LUS EN ENTIER, la frontière de la
 *  validation, et ce qui cite les mouvements (nul : pas lu en entier). */
export interface EntreesDuRemede<M extends MouvementDuRemede> {
  lignes: readonly M[]
  controles: readonly AutreReleveDuRemede[]
  frontiere: string | null
  citations: CitationsDesMouvements | null
}

/** Chaque relevé qui ne tient plus, jugé par le remède de sa carte. */
export function jugerParLeRemede<M extends MouvementDuRemede, C extends ControleDuRemede>(
  releves: readonly ReleveQuiNeTientPlus<C>[], e: EntreesDuRemede<M>,
): JugementDUnReleve<M, C>[] {
  return releves.map((releve): JugementDUnReleve<M, C> => {
    const remede = mouvementsEnTrop(releve, e.lignes, e.citations, e.frontiere, e.controles)
    if (offreUnRetrait(remede)) return { etat: 'retenu', remede }
    if (e.citations === null && remede.mouvements.some((m) => m.refus === REFUS_SANS_CITATIONS)) return { etat: 'citations_illisibles', remede }
    return { etat: 'sans_geste', remede }
  })
}

/** Les mouvements dont il faut lire les citations pour juger ces relevés : ceux que la carte montrerait (`identifiantsACiter`). */
export function identifiantsACiterPourLaValidation<M extends MouvementDuRemede, C extends ControleDuRemede>(
  releves: readonly ReleveQuiNeTientPlus<C>[], e: Omit<EntreesDuRemede<M>, 'citations'>,
): string[] {
  return [...new Set(releves.flatMap((r) => mouvementsEnTrop(r, e.lignes, null, e.frontiere, e.controles).mouvements.map((m) => m.ligne.id)))].sort()
}

/**
 * Les mouvements dont la validation doit lire les citations, pour TOUT le dossier (useClotureDuDossier.ts, une lecture pour tous
 * les exercices qu'elle juge) : ceux que la carte montrerait sous chaque relevé qui ne tient plus, quel que soit l'exercice — un
 * sur-ensemble de ce que chaque exercice lit, jamais moins. Aucun relevé qui ne tient plus, ou un relevé qu'on ne sait pas relire
 * (les comptes pas lus en entier, un contrôle sans période : le préalable se tait ou s'est déjà suspendu, `releveParCompte`) :
 * aucun identifiant, donc aucune requête (`lireLesCitations` sur une liste vide ne lit rien).
 */
export function identifiantsACiterDuDossier<M extends MouvementDuRemede, C extends AutreReleveDuRemede & ControleARelire>(
  comptes: LectureDesComptes, lignes: readonly M[], controles: readonly C[], frontiere: string | null,
): string[] {
  const releve = releveParCompte(comptes, lignes, controles)
  if (releve.etat !== 'parts') return []
  const releves = relevesQuiNeTiennentPlus(releve.parts.map((p) => ({ nom: p.nom, lignes: p.lignes, controles: p.controles })))
  return releves === null || releves.length === 0 ? [] : identifiantsACiterPourLaValidation(releves, { lignes, controles, frontiere })
}

/** Aucune citation : ce que `lireLesCitations` rend, sans requête, pour une liste vide. */
export const AUCUNE_CITATION: CitationsDesMouvements = {
  encaissements: new Set(), ecritures: new Set(), precisions: new Set(), justificatifs: new Set(), assuranceMaladie: new Set(),
  ventilations: new Set(), reglementsGroupes: new Set(),
}

/**
 * Pour un appelant qui ne lit pas la base (les outils de outils/charge/ et de outils/demonstration/, qui jugent une année tirée) :
 * ce que le crochet de Clôture recevrait sans lecture — aucune citation quand aucun mouvement n'est à citer (la lecture d'une liste
 * vide), sinon NUL, « pas lu » : un relevé dont un retrait n'attend que ses citations retient, du côté fermé.
 */
export function citationsSansLecture<M extends MouvementDuRemede, C extends AutreReleveDuRemede & ControleARelire>(
  comptes: LectureDesComptes, lignes: readonly M[], controles: readonly C[], frontiere: string | null,
): CitationsDesMouvements | null {
  return identifiantsACiterDuDossier(comptes, lignes, controles, frontiere).length === 0 ? AUCUNE_CITATION : null
}

/** Le complément du détail du préalable pour un relevé qui retient : les mouvements que la carte offre de retirer, ou la relecture. */
export function complementDuReleveRetenu(j: JugementDUnReleve): string {
  if (j.etat === 'citations_illisibles') return ` ${REFUS_SANS_CITATIONS}`
  const offerts = j.remede.mouvements.filter(retraitOffert)
  return ` Dans Banque, « Retirer ce mouvement » s’offre sur ${offerts.length === 1 ? 'ce mouvement' : 'ces mouvements'} : `
    + `${offerts.map((m) => phraseDuMouvementEnTrop(m, j.remede.releve)).join(' ')}`
}

/** Le message de l'avertissement : les relevés de l'exercice qui ne tiennent plus et que rien ne répare à l'écran. */
export const MESSAGE_DES_RELEVES_SANS_GESTE = 'relevé[s] bancaire[s] de l’exercice qui ne [tient|tiennent] plus depuis [son|leur] import, '
  + 'sans qu’aucun mouvement ne s’en retire d’ici : [il ne retient|ils ne retiennent] pas la validation — à vérifier avant de valider.'

const AU_PLUS = 3

/** Pourquoi la carte n'offre aucun retrait pour ce relevé, avec ses mots : « rien ne se retire d'ici », ou le refus de chaque
 *  mouvement montré (les trois premiers, puis le compte des autres). */
export function raisonSansGeste(remede: RemedeDUnReleve): string {
  if (remede.mouvements.length === 0) return phraseSansMouvementEnTrop(remede.releve)
  const dits = remede.mouvements.slice(0, AU_PLUS).map((m) => `${phraseDuMouvementEnTrop(m, remede.releve)} ${m.refus ?? ''}`.trimEnd())
  const autres = remede.mouvements.length - AU_PLUS
  return `Aucun mouvement de sa période ne se retire d’ici. ${dits.join(' ')}${autres > 0 ? ` Et ${accorder(autres, 'autre mouvement', 'autres mouvements')}.` : ''}`
}

/** Le détail de l'avertissement : chaque relevé, comme la carte le nomme, et sa raison ; puis le seul geste qui reste. */
export function detailDesRelevesSansGeste<C extends ControleDuRemede & ControleARelire>(
  jugements: readonly JugementDUnReleve<MouvementDuRemede, C>[],
): string {
  return jugements.map((j) => `${phraseDuReleveQuiNeTientPlus(j.remede.releve)} ${raisonSansGeste(j.remede)}`).join(' ')
    + ' Un mouvement qui manque revient en réimportant le fichier du relevé sous le même nom ; un écart que rien ne répare d’ici se '
    + 'vérifie contre le relevé de la banque.'
}

/** La ligne de la carte sous un relevé, le drapeau levé : ce qu'il retient, d'après le même calcul. */
export function ceQueRetientCeReleve(remede: RemedeDUnReleve): string {
  return offreUnRetrait(remede)
    ? 'Tant qu’il ne tient pas de nouveau, ce relevé retient la validation de l’exercice qu’il couvre.'
    : 'Aucun mouvement ne s’en retire d’ici : ce relevé ne retient pas la validation, il reste une attention.'
}
