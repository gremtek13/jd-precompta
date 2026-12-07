import { formatMoney } from './format'
import type { Secteur } from './deductionsDuMedecinConventionne'
import { enEurosSaisis, type DeductionsDuMedecinEnBase, type SaisieDesDeductions } from './deductionsDuMedecinVue'

// LES DÉDUCTIONS DU MÉDECIN PROPOSÉES DEPUIS LE VOLET SOCIAL (conception 67, § 8, MEDS2-Q1 (A), tranchée le 07/12/2026) : les deux
// colonnes de `deductions_du_medecin` que le volet social de l'onglet Cotisations dit déjà — le secteur (la profession,
// `medecin_secteur_1` ou `medecin_secteur_2`) et les honoraires conventionnels sans dépassements (DSAV − DSAW, MEDS1-Q3 (A)) — se
// PROPOSENT dans la saisie, jamais écrites sans le clic du cabinet ; une valeur gardée qui s'en écarte est une attention, jamais un
// refus (la table garde les deux colonnes : elles couvrent les années d'avant 2025 et le non conventionné, et se figent avec la
// 2035, quand rien ne fige le volet social). Pur : ni lecture, ni écriture, ni horloge. Rien ne se devine : une profession qui
// n'est pas celle d'un médecin conventionné ne propose rien, des dépassements non dits ne proposent pas d'honoraires.

/** Ce que la section lit d'une ligne de `volet_social_pamc` : l'année, la profession, DSAV et DSAW en centimes. */
export interface VoletSocialDeLAnnee {
  annee: number
  profession: string | null
  honorairesConventionnesCentimes: number | null
  depassementsCentimes: number | null
}

/** Les colonnes de `volet_social_pamc` que la section lit, nommées. */
export const COLONNES_DU_VOLET_SOCIAL = 'id, dossier_id, annee, profession, honoraires_conventionnes, depassements'

/** Un `numeric(14,2)` rendu par PostgREST, en centimes entiers ; `undefined` s'il n'en a pas la forme. */
export function centimesDuNumerique(v: unknown): number | null | undefined {
  if (v === null) return null
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return undefined
  const centimes = Math.round(v * 100)
  if (Math.abs(v * 100 - centimes) > 1e-6 || !Number.isSafeInteger(centimes)) return undefined
  return centimes
}

/** La ligne lue, ou nulle quand elle n'a pas la forme que la base écrit (la lecture du volet social se dit alors illisible). */
export function voletSocialDeLaLigne(l: unknown, dossierId: string): VoletSocialDeLAnnee | null {
  if (typeof l !== 'object' || l === null) return null
  const r = l as Record<string, unknown>
  if (typeof r.id !== 'string' || r.dossier_id !== dossierId || !Number.isSafeInteger(r.annee)) return null
  if (!(r.profession === null || typeof r.profession === 'string')) return null
  const dsav = centimesDuNumerique(r.honoraires_conventionnes)
  const dsaw = centimesDuNumerique(r.depassements)
  if (dsav === undefined || dsaw === undefined) return null
  return { annee: r.annee as number, profession: r.profession, honorairesConventionnesCentimes: dsav, depassementsCentimes: dsaw }
}

const SECTEUR_DE_LA_PROFESSION: Readonly<Record<string, Secteur>> = { medecin_secteur_1: 'secteur_1', medecin_secteur_2: 'secteur_2' }

export type PropositionDuVoletSocial =
  | { proposee: false; phrase: string }
  | { proposee: true; secteur: Secteur; honorairesCentimes: number | null; reserve: string | null }

/** Ce que le volet social de l'année propose ; `volet` : la ligne de l'année, ou `undefined` quand le volet n'est pas saisi. */
export function propositionDuVoletSocial(volet: VoletSocialDeLAnnee | undefined, annee: number): PropositionDuVoletSocial {
  if (volet === undefined) {
    return { proposee: false, phrase: `Le volet social de ${annee} n’est pas saisi (onglet Cotisations) : rien n’en est proposé.` }
  }
  const secteur = volet.profession === null ? undefined : SECTEUR_DE_LA_PROFESSION[volet.profession]
  if (secteur === undefined) {
    return {
      proposee: false,
      phrase: `Le volet social de ${annee} ne dit pas un médecin conventionné de secteur 1 ou 2 : rien n’en est proposé.`,
    }
  }
  const dsav = volet.honorairesConventionnesCentimes
  const dsaw = volet.depassementsCentimes
  if (dsav === null) {
    return { proposee: true, secteur, honorairesCentimes: null, reserve: 'les honoraires conventionnés (DSAV) n’y sont pas dits' }
  }
  if (dsaw === null) {
    return {
      proposee: true, secteur, honorairesCentimes: null,
      reserve: 'les dépassements (DSAW) n’y sont pas dits : les honoraires sans dépassements ne s’en tirent pas',
    }
  }
  if (dsaw > dsav) {
    return { proposee: true, secteur, honorairesCentimes: null, reserve: 'les dépassements (DSAW) y dépassent les honoraires conventionnés (DSAV)' }
  }
  return { proposee: true, secteur, honorairesCentimes: dsav - dsaw, reserve: null }
}

/** La saisie, les champs que le volet social propose remplacés par sa proposition : rien ne part avant le clic d'enregistrement. */
export function saisieAvecLaProposition(saisie: SaisieDesDeductions, p: Extract<PropositionDuVoletSocial, { proposee: true }>): SaisieDesDeductions {
  return {
    ...saisie,
    secteur: p.secteur,
    ...(p.honorairesCentimes === null ? {} : { honoraires: enEurosSaisis(p.honorairesCentimes) }),
  }
}

/** Ce que la proposition dit avant le clic : les valeurs qu'elle remplirait. */
export function phraseDeLaProposition(p: Extract<PropositionDuVoletSocial, { proposee: true }>, annee: number): string {
  const secteur = p.secteur === 'secteur_1' ? 'secteur I' : 'secteur II'
  const honoraires = p.honorairesCentimes === null ? `pas d’honoraires (${p.reserve})`
    : `${formatMoney(p.honorairesCentimes / 100)} d’honoraires conventionnels (DSAV − DSAW)`
  return `Le volet social de ${annee} propose : ${secteur}, ${honoraires}.`
}

/**
 * Les écarts entre la ligne gardée et ce que le volet social propose, une phrase chacun : des attentions, jamais des refus. Une
 * valeur non dite d'un côté ou de l'autre ne s'écarte de rien.
 */
export function ecartsAuVoletSocial(ligne: DeductionsDuMedecinEnBase, p: PropositionDuVoletSocial): string[] {
  if (!p.proposee) return []
  const ecarts: string[] = []
  if (ligne.secteur !== null && ligne.secteur !== p.secteur) {
    ecarts.push(`le secteur gardé n’est pas celui du volet social de ${ligne.annee} (${p.secteur === 'secteur_1' ? 'secteur I' : 'secteur II'})`)
  }
  if (ligne.honoraires_conventionnels_centimes !== null && p.honorairesCentimes !== null
      && ligne.honoraires_conventionnels_centimes !== p.honorairesCentimes) {
    ecarts.push(`les honoraires conventionnels gardés (${formatMoney(ligne.honoraires_conventionnels_centimes / 100)}) ne sont pas ceux `
      + `du volet social de ${ligne.annee} (${formatMoney(p.honorairesCentimes / 100)}, DSAV − DSAW)`)
  }
  return ecarts
}
