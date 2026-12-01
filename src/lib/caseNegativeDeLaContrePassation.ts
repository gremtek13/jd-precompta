// LA CASE QUE LA CONTRE-PASSATION RENDRAIT NÉGATIVE (REPBASE2-Q1 (A), 01/12/2026, écrite sur la recommandation, en autonomie :
// le cabinet n'a pas encore répondu à la fiche). Pur, sans réseau et sans import de `supabase.ts`.
//
// La contre-passation d'une écriture libre figée (EL7, lib/contrePassationDesEcrituresLibres.ts) offre deux effets sur la 2035 :
// hors de la 2035, ou les postes de l'écriture d'origine, au sens inverse. Le second compte la correction dans la 2035 de
// l'exercice OUVERT où elle tombe ; quand ce sens inverse dépasse ce qu'une case de cet exercice compte, la case passe sous zéro,
// et la carte « Case négative » de Clôture retient la validation de cet exercice (lib/prealablesValidation.ts, `cases-negatives`).
// La répétition en base l'a vu (HISTORIQUE.md, « LA RÉPÉTITION D'UNE ANNÉE, EN BASE : LES ÉCRITURES LIBRES ») : la base
// l'accepte, et rien ne le disait au formulaire. Ce module le DIT avant le clic, en avertissement, JAMAIS en refus.
//
// AUCUNE RÈGLE DU MOTEUR N'EST RECOPIÉE : la 2035 de l'exercice se calcule deux fois par `calculerDeclaration2035`, sur les
// mêmes lectures que Clôture (pages/dossier/useClotureDuDossier.ts) — sans la contre-passation, puis avec elle, ajoutée aux
// écritures libres lues comme une écriture libre ordinaire (c'est ainsi que la base l'écrira) —, et les cases négatives sont
// celles de `casesNegatives`, la fonction même de la carte de Clôture. Une case déjà négative sans elle n'est pas « rendue »
// négative par elle : la carte la dit déjà.
//
// MUET EN LE DISANT : tant que les lectures ne sont pas revenues, ou lues en partie, rien ne se calcule, et la phrase le dit.
import { casesNegatives, repartirEnCases, type CaseRemplie } from './cases2035'
import type { Declaration2035 } from './declaration2035'
import { formatMoney } from './format'
import type { EcritureLibreDesExports, EcrituresLibresDesExports } from './ecrituresLibresDesExports'
import { lignesDeLaContrePassation, porteUnPoste, type EcritureContrePassable, type SaisieDeContrePassation } from './contrePassationDesEcrituresLibres'

/** L'identifiant de la contre-passation proposée, le temps du calcul : aucune écriture lue ne le porte. */
export const ID_DE_LA_CONTRE_PASSATION_PROPOSEE = 'contre-passation-proposee'

/** Ce que l'écran sait de la 2035 du dossier : pas encore calculable, illisible (le motif), ou calculable pour tout exercice, avec
 *  des écritures libres en plus de celles lues. */
export type La2035DeLaContrePassation =
  | { etat: 'en_cours' }
  | { etat: 'illisible'; motif: string }
  | { etat: 'lue'; declarationDe: (annee: number, enPlus: readonly EcritureLibreDesExports[]) => Declaration2035 }

/** Une case que la contre-passation ferait passer sous zéro : son montant sans elle, et avec elle. */
export interface CaseRendueNegative {
  case: CaseRemplie['case']
  sans: number
  avec: number
}

export type AvertissementDeLaContrePassation =
  // Rien à juger : hors de la 2035, une écriture sans poste, un dossier en engagement, une date illisible.
  | { etat: 'sans_objet' }
  // Les lectures ne permettent pas le calcul : la phrase le dit.
  | { etat: 'muet'; phrase: string }
  // Aucune case de l'exercice ne passe sous zéro par elle.
  | { etat: 'aucune' }
  | { etat: 'negatives'; annee: number; cases: readonly CaseRendueNegative[]; phrase: string }

/** La contre-passation proposée, telle que la 2035 la lira une fois écrite : une écriture libre ordinaire, à sa date, ses lignes au
 *  sens inverse sous les postes d'origine (lib/contrePassationDesEcrituresLibres.ts, `lignesDeLaContrePassation`). */
export function contrePassationCommeEcritureLibre(
  dossierId: string, e: Pick<EcritureContrePassable, 'id' | 'lignes'>, saisie: Pick<SaisieDeContrePassation, 'date' | 'libelle'>,
): EcritureLibreDesExports {
  return {
    id: ID_DE_LA_CONTRE_PASSATION_PROPOSEE, dossier_id: dossierId, exercice: Number(saisie.date.slice(0, 4)), numero: 0,
    date: saisie.date, libelle: saisie.libelle.trim(), lignes: lignesDeLaContrePassation(e, false), avec_extourne: false,
    piece_citee_id: null, version: 0, cree_par: '', cree_le: '', modifie_par: null, modifie_le: null, contre_passe_id: e.id,
  }
}

/** Les écritures libres lues, avec d'autres en plus ; absentes (le drapeau baissé), celles en plus seules. */
export function avecDesEcrituresLibresEnPlus(
  lues: EcrituresLibresDesExports, enPlus: readonly EcritureLibreDesExports[],
): EcrituresLibresDesExports {
  if (enPlus.length === 0) return lues
  return lues.etat === 'lues'
    ? { etat: 'lues', ecritures: [...lues.ecritures, ...enPlus], auteurs: lues.auteurs }
    : { etat: 'lues', ecritures: [...enPlus], auteurs: new Map() }
}

const DATE = /^(\d{4})-\d{2}-\d{2}$/

/** Ce que le formulaire dit, avant le clic, de l'effet du choix « les postes de l'écriture d'origine » sur les cases de la 2035 de
 *  l'exercice où tombe la contre-passation. Jamais un refus. */
export function avertissementDeLaContrePassation(entree: {
  dossierId: string
  mode: 'tresorerie' | 'engagement'
  ecriture: Pick<EcritureContrePassable, 'id' | 'lignes'>
  saisie: Pick<SaisieDeContrePassation, 'date' | 'libelle' | 'horsDeLa2035'>
  la2035: La2035DeLaContrePassation
}): AvertissementDeLaContrePassation {
  const { dossierId, mode, ecriture, saisie, la2035 } = entree
  const date = DATE.exec(saisie.date)
  if (mode !== 'tresorerie' || saisie.horsDeLa2035 || !porteUnPoste(ecriture) || !date) return { etat: 'sans_objet' }
  const annee = Number(date[1])
  if (la2035.etat === 'en_cours') {
    return { etat: 'muet', phrase: `Ce que ce choix fait aux cases de la 2035 de ${annee} se calcule…` }
  }
  if (la2035.etat === 'illisible') {
    return {
      etat: 'muet',
      phrase: `Ce que ce choix fait aux cases de la 2035 de ${annee} ne se dit pas : ${la2035.motif}. `
        + 'La carte « Case négative » de Clôture le dira une fois la 2035 lue en entier.',
    }
  }
  // Les cases de la 2035 sans elle, telles que `casesNegatives` les lit (`repartirEnCases`), et celles qui sont négatives avec elle.
  const sansElle = repartirEnCases(la2035.declarationDe(annee, []))
  const montantSansElle = new Map([...sansElle.cases, ...sansElle.secondes].map((c) => [c.case.code, c.montant]))
  const avecElle = la2035.declarationDe(annee, [contrePassationCommeEcritureLibre(dossierId, ecriture, saisie)])
  const cases: CaseRendueNegative[] = casesNegatives(avecElle)
    .filter((c) => (montantSansElle.get(c.case.code) ?? 0) >= 0)
    .map((c) => ({ case: c.case, sans: montantSansElle.get(c.case.code) ?? 0, avec: c.montant }))
  if (cases.length === 0) return { etat: 'aucune' }
  const liste = cases.map((c) => `${c.case.code} (${c.case.libelle}) : ${formatMoney(c.sans)} → ${formatMoney(c.avec)}`).join(' ; ')
  return {
    etat: 'negatives', annee, cases,
    phrase: `Sous les postes d’origine, cette contre-passation rend ${cases.length === 1 ? 'négative une case' : `négatives ${cases.length} cases`} `
      + `de la 2035 de ${annee} — ${liste}. Le formulaire n’admet pas de montant négatif : la carte « Case négative » de Clôture `
      + `retiendra la validation de ${annee} tant qu’elle le restera. Hors de la 2035, la contre-passation n’a pas cet effet.`,
  }
}
