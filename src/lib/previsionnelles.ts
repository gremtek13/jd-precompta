import { compteeASonEcheance, cotisationsComptees } from './cotisationRapprochee'
import { couvertureDuReleve } from './echeanceEmprunt'
import type { MouvementBancaire } from './affectationBanque'
import { formatDate, formatMoney } from './format'
import type { CotisationDeclaree, ModeComptable, OrganismeCotisation } from './types'

// L'ÉCHÉANCE PRÉVISIONNELLE ET L'APPEL DÉFINITIF (étape 2035S2, relecture de la 2035 du 01/11/2026, point 2 ; 2035S-Q4,
// réponse (A), recommandée, écrite sans réponse du cabinet, qui a demandé de continuer et d'arbitrer plus tard).
//
// L'échéancier prévisionnel d'une caisse (CARPIMKO, « ÉCHÉANCIER PRÉVISIONNEL » de l'avis de N−1) pose une échéance, le
// 20/01 ; l'appel définitif la fixe à une autre date, le 05/02, et c'est lui que le relevé paie. La création depuis un avis
// ne reconnaissait la prévisionnelle qu'à sa date EXACTE : l'appel s'insérait à côté d'elle, la prévisionnelle qu'aucun
// prélèvement ne paie restait comptée à son échéance (`cotisationsComptees` ne lit pas `previsionnel`), et les deux
// comptaient en BK — 620 € au lieu de 320 €. Aucune unicité en base ne l'empêche.
//
// DEUX GESTES, sans migration :
//   1. à la création depuis un avis, l'appel définitif proposé à une date où rien n'existe REMPLACE la prévisionnelle du
//      même mois qu'aucun paiement ne date — la ligne le dit avant le clic, le clic porte sur elle la date, le montant et
//      `previsionnel = false` (une mise à jour, que `garder_cotisation_valide` accepte hors d'un exercice validé), jamais un
//      remplacement que le cabinet n'a pas vu (`remplacementsDesPrevisionnelles`) ;
//   2. dans la Checklist et dans Clôture, un point en ATTENTION : la prévisionnelle qu'aucun prélèvement ne paie, dans la
//      fenêtre que le relevé couvre — l'appel définitif l'a peut-être remplacée (`previsionnellesSansPaiement`). Il ne
//      retient pas la validation (2035S-Q4, (A)).
//
// Le garde de l'autre côté : une prévisionnelle déjà PAYÉE (prélevée, ou payée depuis le compte personnel) a été payée —
// l'appel d'une autre date est une échéance de plus, réelle, et les deux comptent à juste titre. Elle ne se remplace pas.

// 2035S-Q4 : QUAND L'APPEL DÉFINITIF REMPLACE-T-IL LA PRÉVISIONNELLE ? Réponse (A) : quand il tombe le MÊME MOIS civil. La
// réponse (B) — une fenêtre de quinze jours — s'écrit ici seulement (|écart| ≤ 15 jours) ; la réponse (C) — jamais à la
// création, le point d'attention seul — en rendant `false`.
export function remplaceLaPrevisionnelle(datePrevisionnelle: string, dateDefinitive: string): boolean {
  return datePrevisionnelle.slice(0, 7) === dateDefinitive.slice(0, 7)
}

export interface EcheanceProposee {
  date: string
  montant: number
  previsionnel: boolean
}

/** Ce que l'écran sait d'une échéance du dossier pour juger qu'une prévisionnelle peut se remplacer. */
export interface ContexteDesRemplacements {
  // Le mouvement rapproché qui la paie, quand le relevé en connaît un. Sur une lecture partielle des paiements, on ne le
  // sait pas : `paiementsLus` est faux, et aucun remplacement ne se propose (voir `inconnues`).
  payeeParUnMouvement: (c: CotisationDeclaree) => boolean
  paiementsLus: boolean
  // Figée par un exercice validé : sa date ne change plus (`garder_cotisation_valide`).
  figee: (c: CotisationDeclaree) => boolean
}

export interface RemplacementsDesPrevisionnelles {
  // L'indice de la proposition (dans la liste reçue) → la prévisionnelle qu'elle remplace.
  remplacements: ReadonlyMap<number, CotisationDeclaree>
  // Les propositions dont le mois porte PLUSIEURS prévisionnelles remplaçables : aucune n'est choisie à la place du
  // cabinet ; l'appel s'ajoute, et le point d'attention dira celle qui reste.
  ambigues: ReadonlyMap<number, CotisationDeclaree[]>
  // Les propositions dont une prévisionnelle du mois POURRAIT être remplacée, mais dont le paiement n'a pas été lu : la
  // création se suspend plutôt que d'ajouter l'appel à côté d'elle, ou de remplacer une prévisionnelle déjà prélevée.
  inconnues: ReadonlySet<number>
}

// LES PRÉVISIONNELLES QUE LES APPELS DÉFINITIFS PROPOSÉS REMPLACENT. Pour chaque proposition définitive à une date où
// aucune échéance n'existe (à la même date, la confirmation d'hier la reconnaît déjà), la prévisionnelle du même mois
// (`remplaceLaPrevisionnelle`) : pas à la même date qu'une autre proposition (celle-là la confirme), qu'aucun mouvement ne
// paie, ni le compte personnel, sans versement saisi (le versement ferait foi sur l'appel remplacé), pas figée. Une
// prévisionnelle ne se remplace qu'une fois : les propositions se jugent dans l'ordre de leur date, la première prend la
// prévisionnelle, la suivante s'ajoute.
// COTISR-Q3 (A) : `organisme` est celui de l'avis, dit par le cabinet avant de créer. Seule une prévisionnelle de CET organisme
// se remplace ; une échéance sans organisme à la date de la proposition la retient comme une du même (`sortDeLaProposee`).
// Nul — l'état d'avant la migration des organismes — : la date seule, comme hier.
export function remplacementsDesPrevisionnelles(
  proposees: readonly EcheanceProposee[],
  cotisations: readonly CotisationDeclaree[],
  contexte: ContexteDesRemplacements,
  organisme: OrganismeCotisation | null,
): RemplacementsDesPrevisionnelles {
  const concerne = (c: CotisationDeclaree) => organisme === null || c.organisme == null || c.organisme === organisme
  const duMeme = (c: CotisationDeclaree) => organisme === null || c.organisme === organisme
  const remplacements = new Map<number, CotisationDeclaree>()
  const ambigues = new Map<number, CotisationDeclaree[]>()
  const inconnues = new Set<number>()
  const prises = new Set<string>()
  const datesProposees = new Set(proposees.map((e) => e.date))
  const ordre = proposees.map((e, i) => ({ e, i })).sort((a, b) => a.e.date.localeCompare(b.e.date) || a.i - b.i)
  for (const { e, i } of ordre) {
    if (e.previsionnel || cotisations.some((c) => c.echeance === e.date && concerne(c))) continue
    const candidates = cotisations.filter((c) =>
      duMeme(c) && c.previsionnel && !prises.has(c.id) && c.echeance !== e.date && !datesProposees.has(c.echeance)
      && remplaceLaPrevisionnelle(c.echeance, e.date)
      && !c.paiement_personnel_le && c.montant_verse == null && !contexte.figee(c))
    if (candidates.length === 0) continue
    if (!contexte.paiementsLus) {
      inconnues.add(i)
      continue
    }
    const impayees = candidates.filter((c) => !contexte.payeeParUnMouvement(c))
    if (impayees.length === 1) {
      remplacements.set(i, impayees[0])
      prises.add(impayees[0].id)
    } else if (impayees.length > 1) {
      ambigues.set(i, impayees)
    }
  }
  return { remplacements, ambigues, inconnues }
}

// CE QUE DEVIENT UNE ÉCHÉANCE PROPOSÉE À UNE DATE DÉJÀ PRISE (relecture adverse du 02/12/2026). L'Urssaf renvoie un échéancier
// recalculé aux mêmes dates (le 5 ou le 20 de chaque mois), et deux caisses peuvent prélever le même jour : la création
// reconnaît une échéance existante à sa DATE seule (sans unicité en base, rien d'autre ne l'en empêche), et n'insère rien. La
// règle reste — un montant définitif n'est jamais remplacé sans que le cabinet l'ait vu —, mais la ligne ne disait que
// « Définitif », et l'alerte d'après comptait « déjà à jour » une échéance dont le montant de l'avis n'était porté nulle part.
// Le sort de chaque proposition se dit donc ici, avant le clic et après, sous les mêmes mots :
//   - `confirme` : définitive, à la date d'une prévisionnelle SEULE de ce jour — celle que la création met à jour —, qui prend
//     son montant (à plusieurs, le montant les départage, sinon `montant-different`) ;
//   - `deja-enregistree` : une échéance de ce jour porte déjà ce montant appelé, au centime ;
//   - `montant-different` : une échéance de ce jour existe, d'un autre montant — ni créée, ni reportée sur elle ;
//   - `sans-organisme` (COTISR-Q3 (A)) : l'organisme de l'avis est dit, aucune échéance de CET organisme ce jour-là, mais une
//     échéance dont l'organisme n'est pas dit : elle est peut-être la même — ni créée (elle compterait deux fois), ni
//     confirmée (on ne confirme que le même organisme) ; le cabinet dit son organisme avec « Modifier » ;
//   - `nouvelle` : rien ce jour-là (le remplacement d'une prévisionnelle d'une autre date se juge à part,
//     `remplacementsDesPrevisionnelles`) ;
//   - `confirmation-partagee` : plusieurs lignes retenues de l'avis confirmeraient la même prévisionnelle (`sortsDesProposees`).
export type SortDeLaProposee =
  | { sort: 'nouvelle' }
  | { sort: 'confirme'; prevue: CotisationDeclaree }
  | { sort: 'confirmation-partagee'; prevue: CotisationDeclaree; lignes: number }
  | { sort: 'deja-enregistree' }
  | { sort: 'montant-different'; existantes: CotisationDeclaree[] }
  | { sort: 'sans-organisme'; existantes: CotisationDeclaree[] }

const enCentimes = (n: number) => Math.round(n * 100)

/** `organisme` : celui de l'avis (COTISR-Q3 (A)) — une échéance d'un AUTRE organisme à cette date n'y change rien ; nul : la
 *  date seule, l'état d'avant. */
export function sortDeLaProposee(
  e: EcheanceProposee, cotisations: readonly CotisationDeclaree[], organisme: OrganismeCotisation | null,
): SortDeLaProposee {
  const aCetteDate = cotisations.filter((c) => c.echeance === e.date)
  const ceJour = organisme === null ? aCetteDate : aCetteDate.filter((c) => c.organisme === organisme)
  if (ceJour.length === 0) {
    const sansOrganisme = organisme === null ? [] : aCetteDate.filter((c) => c.organisme == null)
    return sansOrganisme.length === 0 ? { sort: 'nouvelle' } : { sort: 'sans-organisme', existantes: sansOrganisme }
  }
  // Une prévisionnelle SEULE de son jour se confirme. À plusieurs (une prévisionnelle et une définitive du même organisme, deux
  // prévisionnelles, ou deux caisses sous l'organisme non dit), `ceJour[0]` décidait — l'ordre de la lecture, départagé par un
  // identifiant tiré au hasard : la prévisionnelle devant, l'appel la « confirmait » à côté de la définitive qui le porte déjà
  // (relecture adverse du 12/12/2026). Le sort ne dépend plus de l'ordre, et rien ne se choisit à la place du cabinet.
  if (!e.previsionnel && ceJour.length === 1 && ceJour[0].previsionnel) return { sort: 'confirme', prevue: ceJour[0] }
  if (ceJour.some((c) => enCentimes(c.montant_appele) === enCentimes(e.montant))) return { sort: 'deja-enregistree' }
  return { sort: 'montant-different', existantes: ceJour }
}

// LES LIGNES RETENUES DE L'AVIS JUGÉES ENSEMBLE (vague 100, cotisations-tab#1). Un avis qui imprime deux lignes définitives à la
// date d'une prévisionnelle seule de son jour (deux régimes, ou un appel et une régularisation prélevés le même jour) : chacune la
// « confirmait », la seconde mise à jour ne la trouvait plus, et son montant se perdait sous une fausse raison. Une prévisionnelle
// ne se confirme que par UNE ligne : à plusieurs, aucune ne la confirme à la place du cabinet, et chacune le dit avant le clic.
// `proposees` : les seules lignes retenues (`lignesRetenues`), dans leur ordre ; le résultat leur est aligné.
export function sortsDesProposees(
  proposees: readonly EcheanceProposee[], cotisations: readonly CotisationDeclaree[], organisme: OrganismeCotisation | null,
): SortDeLaProposee[] {
  const sorts = proposees.map((e) => sortDeLaProposee(e, cotisations, organisme))
  const parPrevue = new Map<string, number>()
  for (const s of sorts) if (s.sort === 'confirme') parPrevue.set(s.prevue.id, (parPrevue.get(s.prevue.id) ?? 0) + 1)
  return sorts.map((s) => {
    const lignes = s.sort === 'confirme' ? parPrevue.get(s.prevue.id) ?? 0 : 0
    return s.sort === 'confirme' && lignes > 1 ? { sort: 'confirmation-partagee', prevue: s.prevue, lignes } : s
  })
}

/** Ce que la ligne de la proposition dit de son sort, avant le clic ; nul pour une échéance nouvelle. */
export function texteDuSort(e: EcheanceProposee, s: SortDeLaProposee): string | null {
  switch (s.sort) {
    case 'nouvelle':
      return null
    case 'confirme':
      return enCentimes(s.prevue.montant_appele) === enCentimes(e.montant)
        ? `Confirme la prévisionnelle de ce jour (${formatMoney(e.montant)})`
        : `Confirme la prévisionnelle de ce jour : ${formatMoney(s.prevue.montant_appele)} → ${formatMoney(e.montant)}`
    case 'confirmation-partagee':
      return `${s.lignes} lignes de l’avis tombent sur la prévisionnelle de ce jour (${formatMoney(s.prevue.montant_appele)}) : `
        + 'aucune ne la confirme à votre place — décochez celle qui ne la confirme pas ; si l’avis porte les deux, corrigez la '
        + 'prévisionnelle avec « Modifier » et ajoutez l’autre à la main'
    case 'deja-enregistree':
      return 'Déjà enregistrée à cette date, pour ce montant : elle ne sera pas créée de nouveau'
    case 'montant-different':
      return `${s.existantes.length === 1 ? 'Une échéance' : 'Des échéances'} de ${s.existantes.map((c) => formatMoney(c.montant_appele)).join(', ')} `
        + `existe${s.existantes.length === 1 ? '' : 'nt'} déjà à cette date : celle-ci ne sera ni créée, ni reportée sur elle — `
        + 'si l’avis en change le montant, corrigez-la avec « Modifier » ; si elle vient d’un autre organisme, ajoutez-la à la main'
    case 'sans-organisme':
      return `${s.existantes.length === 1 ? 'Une échéance' : 'Des échéances'} de ${s.existantes.map((c) => formatMoney(c.montant_appele)).join(', ')} `
        + `existe${s.existantes.length === 1 ? '' : 'nt'} déjà à cette date, sans organisme : celle-ci ne sera ni créée, ni reportée sur elle — `
        + 'dites son organisme avec « Modifier », puis déposez l’avis de nouveau'
  }
}

// Ce que la ligne de la proposition dit avant le clic.
export function texteDuRemplacement(prevue: Pick<CotisationDeclaree, 'echeance' | 'montant_appele'>): string {
  return `Remplace la prévisionnelle du ${formatDate(prevue.echeance)} (${formatMoney(prevue.montant_appele)})`
}
export function texteDeLAmbiguite(prevues: readonly Pick<CotisationDeclaree, 'echeance'>[]): string {
  return `S’ajoute : ${prevues.length} prévisionnelles de ce mois (${prevues.map((p) => formatDate(p.echeance)).join(', ')}), aucune n’est remplacée à votre place`
}

// LES PRÉVISIONNELLES QU'AUCUN PAIEMENT NE DATE, DANS LA FENÊTRE QUE LE RELEVÉ COUVRE — le point d'attention. Comptées à
// leur échéance (`compteeASonEcheance` : ni un prélèvement rapproché qui s'écrit, ni un paiement depuis le compte personnel),
// marquées prévisionnelles, datées entre le premier mouvement du relevé (après la frontière des exercices validés) et le
// dernier, moins la marge laissée au prélèvement (`couvertureDuReleve`, celle des échéances d'emprunt) : un relevé lu qui
// ne porte pas son prélèvement dit qu'elle n'a peut-être jamais été payée — l'appel définitif l'a remplacée. Hors de cette
// fenêtre, rien : avant le premier relevé rien n'a été importé, après le dernier le prélèvement n'est peut-être pas passé.
// `lignes` : TOUT le relevé lu (la fenêtre), dont `cotisationsComptees` ne retient que les rapprochés.
export function previsionnellesSansPaiement(
  cotisations: readonly CotisationDeclaree[],
  lignes: readonly MouvementBancaire[],
  mode: ModeComptable,
  frontiere: string | null,
): CotisationDeclaree[] {
  const couverture = couvertureDuReleve(lignes, frontiere)
  if (!couverture) return []
  return cotisationsComptees(cotisations, lignes, mode)
    .filter((c) => c.cotisation.previsionnel && compteeASonEcheance(c)
      && c.cotisation.echeance >= couverture.debut && c.cotisation.echeance <= couverture.fin)
    .map((c) => c.cotisation)
    .sort((a, b) => a.echeance.localeCompare(b.echeance) || a.id.localeCompare(b.id))
}
