import { formatDate, formatMoney } from './format'
import { sourcesHorsDesCategories, type EntreesParNature } from './franchiseParNature'
import { accorder, enumererAuPlus } from './pluriel'
import {
  jugerLaFranchise, RESERVE_DE_L_ENGAGEMENT, RESERVE_DE_LA_TRESORERIE, RESERVE_DU_PRORATA, reserveSurLeDebut, seuilDit,
  type ConstatDeLaFranchise, type DebutDeLaFranchise,
} from './seuilsDeLaFranchise'
import { chiffresDeLaFranchise } from './soinsRemboursesDeLaFranchise'
import type { StatutTva } from './types'

// LES RECETTES TAXABLES D'UN DOSSIER EXONÉRÉ, CONFRONTÉES AUX SEUILS DE LA FRANCHISE EN BASE (référentiel, TVA-164 à TVA-171 ;
// comparaison n° 3, rang 03 ; TVACMP-Q1 (A), tranchée le 08/12/2026 : « une nature « taxable » de plus pour une catégorie de
// recette d'un dossier exonéré, comptée contre les seuils de la franchise, et une attention au dépassement » ; la migration
// n° 43, `nature_taxable_des_recettes`, en production depuis le 10/12/2026, 310, collée par le cabinet, TVACMPQ1-migration (A) :
// supabase/schema/20261210090100_nature_taxable_des_recettes.sql ; TVACMPQ1-Q1 à Q4 tranchées (A) le 10/12/2026, telles qu'écrites). Un praticien de santé exonéré (CGI, art. 261, 4, 1°) qui réalise aussi des opérations taxables — une expertise, un
// acte esthétique non remboursé, la redevance que lui verse un collaborateur pour des locaux équipés, la vente de produits — en
// est redevable dès qu'elles passent les seuils de la franchise en base ; rien ne le disait : le point de la Vue d'ensemble
// (lib/seuilsDeLaFranchise.ts, lib/franchiseParNature.ts) ne juge qu'un dossier en franchise.
//
// LA RÈGLE (lue sur le BOFiP le 09/12/2026 ; les articles du CGI n'ont pas pu être relus sur Légifrance, qui refuse cet
// environnement : ils sont cités comme le BOFiP et lib/seuilsDeLaFranchise.ts, lu le 04/12/2026, les citent) :
//  - seules les prestations de soins à finalité thérapeutique sont exonérées ; les expertises médicales sont soumises à la TVA ;
//    la redevance que le collaborateur verse au titulaire rémunère la mise à disposition de locaux aménagés, soumise à la TVA
//    (BOI-TVA-CHAMP-30-10-20-10-20250409, § 40, § 80, § 230 et § 240) ;
//  - « les prestations de soins exonérées de TVA en application du 1° du 4 de l'article 261 du CGI ne sont pas prises en compte
//    dans le chiffre d'affaires de référence d'un professionnel du soin qui réalise par ailleurs des prestations de services
//    entrant dans le champ de la TVA sans bénéficier d'une exonération de TVA » ; les sommes versées pour des locaux équipés
//    « sont à retenir dans le chiffre d'affaires de référence pour apprécier le plafond de franchise en base de la TVA »
//    (BOI-TVA-DECLA-40-10-10-20260701, § 230) : les recettes taxables, SEULES, se jugent aux seuils de l'art. 293 B, I, à l'année
//    précédente et à l'année en cours, l'année du début ajustée (art. 293 D, III) ;
//  - un seuil passé, la franchise cesse pour les opérations taxables (art. 293 B, I et II ; BOI-TVA-DECLA-40-10-20-20260701,
//    § 160 : les encaissements de prestations rendues avant le jour du dépassement ne sont pas soumis) ; les soins, eux, restent
//    exonérés, quel que soit le chiffre (art. 261, 4, 1°) — LA LECTURE RETENUE, dite au cabinet (TVACMPQ1-Q2).
//
// LE CALCUL, PAR LE MÊME MOTEUR, JAMAIS UN SECOND : le cumul des recettes taxables est la différence exacte de deux calculs de
// `chiffresDeLaFranchise` (lib/soinsRemboursesDeLaFranchise.ts, donc de l'onglet Estimation), les sources entières moins les
// sources privées des recettes des catégories dites « taxable » (`sourcesHorsDesCategories`, lib/franchiseParNature.ts) — la
// méthode de la 307 pour les exonérées, retournée : là, on retranche ce que la nature dit ; ici, on ne garde qu'elle. Les soins
// remboursés que le relevé associe à l'assurance maladie, même rangés sous une catégorie « taxable », restent hors du cumul (la
// même différence pour `soinsRembourses`), et la phrase le dit. Le jugement est celui de lib/seuilsDeLaFranchise.ts
// (`jugerLaFranchise`), appelé sur ce cumul comme pour un dossier en franchise : mêmes seuils par millésime, mêmes centimes
// entiers, même prorata de l'année du début, même premier jour du dépassement.
//
// CE QUI NE SE JUGE PAS, ET SE DIT : une recette taxable rangée sous une catégorie sans nature, les ventes facturées et les
// écritures libres (qui ne portent pas de catégorie) ne comptent pas (TVACMPQ1-Q4) — un dépassement peut se manquer, jamais
// s'annoncer à tort ;
// la case « profession à seuils propres » n'est pas lue pour un dossier exonéré (TVACMPQ1-Q3), ni la nature « activité propre ».
// Muet hors d'un dossier exonéré, sans catégorie « taxable », sur une lecture partielle (recettes, associations ou natures) ou des
// natures d'un autre dossier ; jamais « sous les seuils ».
//
// LE DRAPEAU BAISSÉ, RIEN NE CHANGE À L'OCTET : le jugement est « sans objet », la Vue d'ensemble ne lit rien de plus pour un
// dossier exonéré et n'ajoute aucun point, l'écran des natures n'offre ni ne lit « taxable » (une ligne qui la porterait rend la
// lecture illisible, du côté fermé), et la restauration refuse une sauvegarde qui la porte. PUR : ni base, ni réseau, ni horloge.

/**
 * Levé avec la migration `nature_taxable_des_recettes` (la préparée 43, en production depuis le 10/12/2026, 310, rangée dans supabase/schema/) : la Vue d'ensemble lit les
 * recettes et les natures d'un dossier exonéré et dit le dépassement, l'écran des natures offre « taxable » dans un dossier
 * exonéré, la lecture l'admet, la restauration ne la refuse plus. Baissé, l'état d'hier, que les formes « selon » et les
 * paramètres explicites gardent éprouvé.
 */
export const NATURE_TAXABLE_PREVUE = true

/** La nature que la migration ajoute à la contrainte `natures_de_recette_pour_la_franchise_nature`. */
export const NATURE_TAXABLE = 'taxable' as const

export type JugementDesRecettesTaxables =
  | { etat: 'sans_objet' }
  | { etat: 'illisible'; motif: string }
  // Le jugement d'aujourd'hui (lib/seuilsDeLaFranchise.ts) sur le seul cumul des catégories « taxable » ; `seuilsPropres` : la case
  // du dossier est cochée, et la phrase dit qu'elle n'est pas lue.
  | { etat: 'jugee'; seuils: 'services' | 'ensemble'; constats: ConstatDeLaFranchise[]; debutActivite: DebutDeLaFranchise; seuilsPropres: boolean }

/** Le jugement, au drapeau de la migration. */
export function jugerLesRecettesTaxables(e: EntreesParNature): JugementDesRecettesTaxables {
  return jugerLesRecettesTaxablesSelon(e, NATURE_TAXABLE_PREVUE)
}

/** Le jugement, au drapeau `prevue` : baissé, « sans objet » — rien ne se dit. */
export function jugerLesRecettesTaxablesSelon(e: EntreesParNature, prevue: boolean): JugementDesRecettesTaxables {
  if (!prevue || e.statut !== 'exonere' || e.recettes === null || e.natures.etat === 'absentes') return { etat: 'sans_objet' }
  if (e.recettes.etat === 'illisible') return { etat: 'illisible', motif: e.recettes.motif }
  // Des natures lues en partie, ou d'un autre dossier : rien ne se juge (une catégorie « taxable » manquée tairait un dépassement,
  // une d'ailleurs le ferait dire).
  if (e.natures.etat === 'illisibles') return { etat: 'illisible', motif: e.natures.motif }
  const r = e.recettes
  if (e.natures.dossierId !== r.dossierId || e.natures.natures.some((n) => n.dossier_id !== r.dossierId)) {
    return { etat: 'illisible', motif: 'les natures de recette lues ne sont pas celles de ce dossier' }
  }
  const taxables = new Set(e.natures.natures.filter((n) => n.nature === NATURE_TAXABLE).map((n) => n.categorie_id))
  if (taxables.size === 0) return { etat: 'sans_objet' }
  const entier = chiffresDeLaFranchise(r.sources, r.mouvementsDesSoins, r.assujettiTva, e.mode)
  if (!entier.ok) return { etat: 'illisible', motif: entier.motif }
  const horsTaxables = chiffresDeLaFranchise(sourcesHorsDesCategories(r.sources, taxables), r.mouvementsDesSoins, r.assujettiTva, e.mode)
  if (!horsTaxables.ok) return { etat: 'illisible', motif: horsTaxables.motif }
  // Le jugement d'un dossier en franchise, sur le cumul des seules recettes taxables : le dossier exonéré est, pour elles, dans la
  // situation d'un assujetti qui bénéficie de la franchise tant que son chiffre d'affaires de référence reste sous les seuils.
  const j = jugerLaFranchise({
    statut: 'franchise', mode: e.mode, aujourdHui: e.aujourdHui, anneesValidees: e.anneesValidees,
    sources: {
      etat: 'lues', dossierId: r.dossierId, debutActivite: r.debutActivite,
      chiffreDAffaires: (debut, fin) => entier.chiffreDAffaires(debut, fin) - horsTaxables.chiffreDAffaires(debut, fin),
      soinsRembourses: (debut, fin) => entier.soinsRembourses(debut, fin) - horsTaxables.soinsRembourses(debut, fin),
    },
  })
  return j.etat === 'jugee' ? { ...j, seuilsPropres: e.natures.seuilsPropres } : j
}

/** Le nombre de constats ; zéro sans objet ou sur une lecture partielle (le point se tait). */
export function nombreDeConstatsTaxables(j: JugementDesRecettesTaxables): number {
  return j.etat === 'jugee' ? j.constats.length : 0
}

// ── Les mots du point ────────────────────────────────────────────────────────────────────────────────────────────────

export const LIBELLE_DES_RECETTES_TAXABLES =
  'seuil[s] de la franchise en base [dépassé|dépassés] par les recettes dites taxables — leur TVA est à examiner'

/** Les soins remboursés rangés sous une catégorie « taxable », retirés du cumul, dits après le constat ; vide s'il n'y en a pas. */
function soinsDits(k: ConstatDeLaFranchise): string {
  if (k.soinsRetires === undefined) return ''
  return ` Ce cumul est compté hors des crédits du relevé associés à des paiements de l’assurance maladie et rangés sous une `
    + `catégorie dite taxable (${formatMoney(k.soinsRetires / 100)}) : des soins remboursés, exonérés (art. 261, 4, 1° du CGI).`
}

const LES_SOINS_LE_RESTENT = 'les soins exonérés (art. 261, 4, 1° du CGI) le restent.'

/** Un constat dit : les recettes taxables seules, la date, et que les soins restent exonérés. */
export function phraseDuConstatTaxable(k: ConstatDeLaFranchise): string {
  if (k.nature === 'annee_precedente') {
    return `Recettes taxables de ${k.annee - 1} : ${formatMoney(k.centimes / 100)}, au-delà ${seuilDit(k)} — la franchise ne `
      + `s’applique plus à ces opérations depuis le 1er janvier ${k.annee} (art. 293 B, I du CGI) ; ${LES_SOINS_LE_RESTENT}`
      + soinsDits(k)
  }
  return `Recettes taxables de ${k.annee} : le cumul depuis le 1er janvier passe au-delà ${seuilDit(k)} le ${formatDate(k.date)} `
    + `(${formatMoney(k.centimes / 100)}) — la TVA est due sur ces opérations à compter de ce jour (art. 293 B, II du CGI) ; `
    + `${LES_SOINS_LE_RESTENT} Recettes taxables encaissées du ${formatDate(k.date)} au ${formatDate(k.jusquAu)} inclus : `
    + `${formatMoney(k.depuis / 100)} ; celles de prestations rendues avant le ${formatDate(k.date)} ne sont pas soumises à la `
    + `TVA (BOI-TVA-DECLA-40-10-20, § 160).` + soinsDits(k)
}

export const RESERVE_DES_RECETTES_TAXABLES = 'Seules les recettes des catégories dites « taxable » se comptent, encaissées, comme '
  + 'l’onglet Estimation les compte : les soins exonérés ne sont pas pris en compte dans le chiffre d’affaires de référence d’un '
  + 'professionnel du soin qui réalise aussi des prestations taxables (BOI-TVA-DECLA-40-10-10, § 230). Une recette taxable rangée '
  + 'sous une catégorie sans nature, les ventes facturées et les écritures libres n’y entrent pas : un dépassement peut se manquer. '
  + 'À confronter au chiffre d’affaires de l’art. 293 D du CGI, qui exclut aussi les cessions de biens d’investissement.'

export const RESERVE_DES_SEUILS_PROPRES_D_UN_EXONERE = 'La case « profession à seuils propres » est cochée : elle n’est pas lue '
  + 'pour un dossier exonéré, ni la nature « activité propre » ; les recettes taxables se jugent ici aux seuils de l’art. 293 B, I.'

/** Le détail du point : chaque constat, puis les réserves. Indéfini sans constat. */
export function detailDesRecettesTaxables(j: JugementDesRecettesTaxables): string | undefined {
  if (j.etat !== 'jugee' || j.constats.length === 0) return undefined
  const regime = j.seuils === 'ensemble' ? RESERVE_DE_L_ENGAGEMENT : RESERVE_DE_LA_TRESORERIE
  const debut = j.debutActivite.etat === 'lu' && j.debutActivite.date !== null
    ? (j.constats.some((k) => k.prorata) ? ` ${RESERVE_DU_PRORATA}` : '')
    : ` ${reserveSurLeDebut(j.debutActivite)}`
  const propres = j.seuilsPropres ? ` ${RESERVE_DES_SEUILS_PROPRES_D_UN_EXONERE}` : ''
  return `${j.constats.map(phraseDuConstatTaxable).join(' ')} ${RESERVE_DES_RECETTES_TAXABLES} ${regime}${debut}${propres}`
}

// ── La lecture de la Vue d'ensemble ──────────────────────────────────────────────────────────────────────────────────

/**
 * La Vue d'ensemble lit-elle les recettes et les natures du dossier ? En franchise, comme hier ; exonéré, les deux drapeaux levés
 * (celui des natures, la 307, et celui-ci) : le point des recettes taxables les juge. Tout autre statut ne lit rien de plus.
 */
export function franchiseALire(statut: StatutTva | null, naturesPrevues: boolean, taxablePrevue: boolean): boolean {
  return statut === 'franchise' || (statut === 'exonere' && naturesPrevues && taxablePrevue)
}

// ── L'écran des natures ──────────────────────────────────────────────────────────────────────────────────────────────

/** Ce que l'écran des natures sait du statut de TVA du dossier, pour offrir « taxable » : rien (le drapeau baissé : la nature ne
 *  s'offre pas et le statut ne se lit pas), le statut lu, ou le motif d'une lecture ratée. */
export type StatutPourLaNatureTaxable =
  | { etat: 'sans_objet' }
  | { etat: 'lu'; statut: StatutTva | null }
  | { etat: 'illisible'; motif: string }

export const STATUT_SANS_OBJET: StatutPourLaNatureTaxable = { etat: 'sans_objet' }

export const REFUS_TAXABLE_PAS_EN_BASE = 'La nature « taxable » ne se pose pas encore : la base ne l’admet pas (la migration '
  + 'nature_taxable_des_recettes).'

/** TVACMPQ1-Q1, la réponse prudente : une règle de l'écran — la base ne juge pas le statut (la doctrine de la 307). */
export const REFUS_TAXABLE_HORS_D_UN_EXONERE = 'La nature « taxable » ne se pose que dans un dossier exonéré de TVA (onglet TVA) : '
  + 'en franchise, toutes les recettes comptent déjà contre les seuils ; redevable, aucune ne s’y juge.'

export function refusTaxableStatutIllisible(motif: string): string {
  return `Le statut de TVA du dossier n’a pas pu être lu (${motif}) : la nature « taxable » ne se pose pas.`
}

/** Le refus de poser « taxable », ou `null` : le drapeau baissé, un statut illisible, un dossier qui n'est pas exonéré. */
export function refusDeLaNatureTaxable(s: StatutPourLaNatureTaxable): string | null {
  if (s.etat === 'sans_objet') return REFUS_TAXABLE_PAS_EN_BASE
  if (s.etat === 'illisible') return refusTaxableStatutIllisible(s.motif)
  return s.statut === 'exonere' ? null : REFUS_TAXABLE_HORS_D_UN_EXONERE
}

/** Ce que l'écran dit d'une catégorie « taxable » d'un dossier qui n'est pas (ou plus) exonéré ; `null` sinon. */
export function noteDeLaNatureTaxable(s: StatutPourLaNatureTaxable): string | null {
  return s.etat === 'lu' && s.statut !== 'exonere'
    ? 'Le dossier n’est pas exonéré de TVA : la nature « taxable » ne change rien aujourd’hui ; elle se retire ou se change.'
    : null
}

// ── La restauration ──────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Les natures « taxable » d'une sauvegarde, que la base d'arrivée n'admet pas sans la migration (`migrationEnBase`, le drapeau) :
 * refusées ici, avant toute écriture, plutôt qu'à la contrainte, le dossier à moitié écrit. La migration en base, rien.
 */
export function refusDesNaturesTaxablesALaRestauration(
  contenu: Readonly<Record<string, readonly unknown[] | undefined>>, migrationEnBase: boolean,
): string[] {
  if (migrationEnBase) return []
  const taxables = (contenu.natures_de_recette_pour_la_franchise ?? [])
    .filter((l) => (l as { nature?: unknown } | null)?.nature === NATURE_TAXABLE)
  const n = taxables.length
  if (n === 0) return []
  // Les catégories nommées, par le libellé que la sauvegarde porte (relecture du 12/12/2026 : le refus les comptait sans les
  // nommer) ; trois au plus, puis « et N autres ».
  const libelles = new Map((contenu.categories ?? []).map((c) => {
    const lue = (c ?? {}) as { id?: unknown; libelle?: unknown }
    return [String(lue.id), typeof lue.libelle === 'string' && lue.libelle.trim() !== '' ? lue.libelle.trim() : null] as const
  }))
  const noms = taxables.map((l) => {
    const id = String((l as { categorie_id?: unknown }).categorie_id)
    const libelle = libelles.get(id)
    return libelle ? `« ${libelle} »` : `une catégorie que la sauvegarde ne nomme pas (${id})`
  })
  return [`La sauvegarde porte ${accorder(n, 'catégorie')} de nature « taxable » (TVACMP-Q1) : ${enumererAuPlus(noms, 3)}. La base `
    + 'd’arrivée ne l’admet pas encore (la migration nature_taxable_des_recettes). La restauration s’arrêterait à elles, le dossier '
    + 'à moitié écrit ; elle se refuse donc avant toute écriture.']
}
