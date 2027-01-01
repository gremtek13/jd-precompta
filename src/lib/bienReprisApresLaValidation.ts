import { cumulReprisApresLaValidation } from './amortissements'
import { BIEN_REPRIS_APRES_LA_VALIDATION_PREVU } from './bienReprisApresLaValidationDrapeau'
import { cumulReprisSaisi, refusDuCumulFige, refusDuCumulReprisAu, type SaisieDuCumulRepris } from './cumulRepris'
import { anneeDe, formatDate } from './format'
import type { Immobilisation } from './types'

// UN BIEN D'AVANT LA REPRISE, OUBLIÉ, INSCRIT APRÈS LA VALIDATION (BIENREPRIS2-Q1 (B), réponse du cabinet du 27/12/2026 : « admettre
// un bien repris dont le cumul est repris au dernier 31 décembre validé, sans rien changer à l'exercice figé »). Le jumeau, à
// l'écran, de la préparée n° 142 `bien_repris_apres_la_validation` (supabase/schema/20261228100000_…, en production depuis le 29/12/2026, 347) : la base n'inscrit ce bien
// que sans pièce, acquis avant l'ouverture, son cumul arrêté au 31 décembre du dernier exercice validé — la frontière —, et
// `cumul_repris_apres_la_validation` dit ce cas en un seul endroit, que `cumulReprisApresLaValidation` (lib/amortissements.ts) redit.
// Ce module porte ce que le formulaire « Ajouter un bien repris » en dit avant le clic et ce qu'il écrit ; les moteurs lisent la
// règle des exercices couverts (`dotationDansLeCumulRepris`, lib/amortissements.ts).
//
// LE DRAPEAU BAISSÉ (`BIEN_REPRIS_APRES_LA_VALIDATION_PREVU`, lib/bienReprisApresLaValidationDrapeau.ts) : rien n'est offert, le
// refus d'hier se dit (`garder_bien_valide` : « … : un bien acquis dans cet exercice ne s'inscrit plus au registre. »).

export { BIEN_REPRIS_APRES_LA_VALIDATION_PREVU }

/** Le 31 décembre où s'arrête le cumul d'un bien d'avant la reprise inscrit maintenant : la fin du dernier exercice validé
 *  (`frontiere`), le drapeau levé, dans un dossier ouvert par une balance reprise dont un exercice est validé. Nul sinon : le
 *  formulaire d'hier — sans exercice validé, le cumul au 31 décembre de la reprise ; avec, le refus de la base. */
export function dateDuCumulApresLaValidation(ouverture: string | null, frontiere: string | null): string | null {
  if (!BIEN_REPRIS_APRES_LA_VALIDATION_PREVU) return null
  return cumulReprisApresLaValidation(frontiere, ouverture, frontiere) ? frontiere : null
}

/** Le bien est-il un bien d'avant la reprise inscrit après la validation (sans pièce, son cumul arrêté après le 31 décembre de
 *  la reprise et au plus tard à la frontière) ? Le drapeau levé seulement : sa fiche garde alors la date de son cumul. */
export function bienInscritApresLaValidation(
  bien: Pick<Immobilisation, 'piece_id' | 'cumul_repris_au'>,
  ouverture: string | null,
  frontiere: string | null,
): boolean {
  return BIEN_REPRIS_APRES_LA_VALIDATION_PREVU && bien.piece_id == null
    && cumulReprisApresLaValidation(bien.cumul_repris_au, ouverture, frontiere)
}

/** Ce que la base refuserait de l'inscription, dit avant le clic : le cumul est obligatoire — sans lui, la garde de la n° 142
 *  garde le refus d'hier —, puis les contraintes de la base sur ce cumul, à sa date. La garde du cumul (`refusDuCumulFige`) se dit
 *  après, chez l'appelant, comme pour tout bien. */
export function refusDuBienReprisApresLaValidation(saisie: SaisieDuCumulRepris, au: string): string | null {
  if (cumulReprisSaisi(saisie.cumulRepris) === null) {
    return `Un exercice est validé : un bien d’avant la reprise ne s’inscrit plus qu’avec le cumul de ses amortissements au `
      + `${formatDate(au)}. Saisissez-le.`
  }
  return refusDuCumulReprisAu(saisie, au)
}

/** Ce que la base refuserait du cumul changé dans la fiche d'un bien, aux mots de la garde qui refuse la première (R2-cumul,
 *  01/01/2027). Un bien qui porte une écriture validée — pour le bien inscrit après la validation, sa dotation du premier exercice
 *  validé qui suit le cumul — ne change plus en rien : `garder_bien_valide` (déclencheur `immobilisations_figees_par_la_validation`)
 *  passe avant `garder_cumul_repris` (`immobilisations_garde_du_cumul_repris`), les déclencheurs d'une table se jouant dans l'ordre
 *  de leurs noms, et c'est sa phrase que la base rend. Sinon, la garde du cumul (`refusDuCumulFige`). `anneeDuBienFige` : l'exercice
 *  de la première écriture validée du bien (`biensFiges`, lib/validationExercice.ts), absent pour un bien qui n'en porte aucune.
 *  Rien quand le cumul ne change pas. */
export function refusDuCumulDansLaFiche(
  origine: Pick<Immobilisation, 'cumul_repris' | 'cumul_repris_au'>,
  apres: { cumul_repris: number | null; cumul_repris_au: string | null },
  anneesValidees: readonly number[],
  anneeDuBienFige: number | undefined,
): string | null {
  const change = (origine.cumul_repris ?? null) !== apres.cumul_repris || (origine.cumul_repris_au ?? null) !== apres.cumul_repris_au
  if (!change) return null
  if (anneeDuBienFige !== undefined) {
    return `Ce bien porte une écriture validée de l’exercice ${anneeDuBienFige} : sa valeur, ses dates et sa durée ne changent plus.`
  }
  return refusDuCumulFige(origine, apres, anneesValidees)
}

/** Ce que l'écran écrit : le cumul au centime et la date de la frontière, ou les deux nuls (champ vide ou illisible, que le
 *  refus retient avant). */
export function champsDuCumulApresLaValidation(texte: string, au: string): { cumul_repris: number | null; cumul_repris_au: string | null } {
  const cumul = cumulReprisSaisi(texte)
  if (cumul === null || !Number.isFinite(cumul)) return { cumul_repris: null, cumul_repris_au: null }
  return { cumul_repris: Math.round(cumul * 100) / 100, cumul_repris_au: au }
}

/** Les années que le cumul couvre depuis l'ouverture : celles des exercices validés, dont aucune dotation de ce bien ne s'écrit. */
function anneesCouvertes(ouverture: string, au: string): string {
  const premiere = anneeDe(ouverture)
  const derniere = anneeDe(au)
  return premiere === derniere ? `${premiere}` : `${premiere} à ${derniere}`
}

/** Ce que l'inscription fait, dit sous le champ du cumul. */
export function ceQueFaitLInscriptionApresLaValidation(au: string): string {
  return `Le dossier a un exercice validé, jusqu’au ${formatDate(au)} : un bien d’avant la reprise s’inscrit encore, avec le cumul de `
    + `ses amortissements à ce jour. Son plan continue depuis ce cumul, et ses dotations s’écrivent et comptent en case CH à partir `
    + `de ${anneeDe(au) + 1}.`
}

/** Le cumul à saisir (BIENREPRIS4-Q1 (A), réponse du cabinet du 28/12/2026 : « Le cumul de l'ancien tableau, et une attention qui
 *  dit l'écart avec le compte 28. ») : celui que l'ancien tableau d'amortissement du bien arrête à la frontière, jamais celui des
 *  comptes — le tableau fait foi. Dit sous le champ. */
export function cumulASaisirApresLaValidation(au: string): string {
  return `Saisissez le cumul que l’ancien tableau d’amortissement du bien arrête au ${formatDate(au)}, et non celui des comptes : `
    + 'le tableau fait foi.'
}

/** Ce qu'elle ne fait pas, dit aussi avant le clic. L'écart du cumul avec le compte 28 se dit dans la Vue d'ensemble
 *  (lib/cumulsApresLaValidationConfrontes.ts, BIENREPRIS4-Q1 (A)). */
export function ceQueNeFaitPasLInscriptionApresLaValidation(ouverture: string, au: string): string {
  return `Rien des exercices validés ne change : aucune dotation de ce bien ne s’écrit ni ne se déduit pour ${anneesCouvertes(ouverture, au)}, `
    + 'leur 2035, leurs à-nouveaux et leur bilan restent ceux qui ont été validés, et la confrontation de la reprise au registre ne '
    + 'le juge pas. La dotation de ces exercices, jamais passée aux écritures, ne se déduira plus : l’écart que le cumul laisse avec '
    + 'le compte 28 se dit dans la Vue d’ensemble.'
}
