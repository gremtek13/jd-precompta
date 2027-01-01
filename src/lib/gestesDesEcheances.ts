import type { LigneEcritureMouvement, MouvementBancaire } from './affectationBanque'
import { lireLaSaisie as lireUnNombre, nombreEnSaisie, PRIX_SIGNE } from './saisieDecimale'
import { planDuMouvement, type BanquesDuDossier } from './banqueDuMouvement'
import { AUTRES_IMPOTS_DES_COTISATIONS_PREVUS, compteDesAutresImpots, lireLaPartAutresImpots } from './autresImpotsDesCotisations'
import {
  autresImpotsDeLEcriture, csgDeLEcriture, ecritureDeLaCotisation, montantDeLEcheance, refusRapprochementCotisation,
} from './cotisationRapprochee'
import { CONNEXION_COUPEE } from './coupureDuReseau'
import { formatDate, formatMoney } from './format'
import type { PlanComptable } from './planComptable'
import { dateFigee } from './validationExercice'
import type { CotisationDeclaree, EcritureBrouillon, ModeComptable } from './types'
import {
  NATURES_A_PART, REGULARISATION_DES_COTISATIONS_EXPORTEE, descriptionDite, lireLaDescription, partDite, saisieDeLaDescription,
  type DescriptionDeLEcheance, type SaisieDeLaDescription,
} from './regularisationDesCotisations'

// « MODIFIER » ET « RÉUNIR » UNE ÉCHÉANCE DE COTISATION (relecture du 03/11/2026, D1 et D5 ; COT-Q1 et COT-Q3, écrites sur la
// recommandation le 04/11/2026). Les règles et les mots, ici ; l'onglet Cotisations les montre avant le clic et écrit.
//
// « MODIFIER » (COT-Q3) : l'onglet n'offrait que « Ajouter » et « Retirer ». Corriger une CSG-CRDS connue après coup (le
// décompte annuel), poser 0 sur une caisse de retraite que l'avertissement « CSG-CRDS non saisie » citait à tort, poser un
// versé de 0 € sur une mensualité couverte par un crédit — sa CSG-CRDS avec lui, à 0 : rien n'est prélevé, et la base ne borne
// la CSG-CRDS qu'à ce que l'échéance pèse (`refusDesMontantsDeLEcheance`, relecture adverse du 12/12/2026) : il fallait retirer l'échéance — ce qui remet son prélèvement à
// traiter et retire son écriture —, la ressaisir et la rapprocher de nouveau. Une mise à jour directe suffit : la policy
// `cotisations_declarees_all` la permet au cabinet, et deux déclencheurs la jugent — `garder_cotisation_valide` (« % : cette
// échéance ne change plus. », et une date d'un exercice figé sans mouvement : « % : une échéance ne s'y ajoute plus. ») et
// `garder_paiement_personnel` (les montants d'une échéance payée depuis le compte personnel ne changent pas tant que ce
// paiement tient). Ces refus se disent ici avant le clic, sous les mots de la base.
//
// SA DESCRIPTION SEULE RESTE OUVERTE (TNS-Q2) : une échéance figée par la validation, ou payée depuis le compte personnel,
// ne change plus ni de montants ni de date, mais son organisme, son année payée, sa nature et sa part qui régularise
// l'année d'avant (TNS-Q2-B) se disent encore — la
// migration `regularisation_des_cotisations` les sort de la comparaison du gel, et `garder_paiement_personnel` ne garde
// que les montants et le dossier. Ni la 2035, ni l'instantané validé, ni une écriture ne les lisent, et l'estimation de
// la régularisation d'une année validée, celle qui sert, les exige. « Modifier » l'admet alors pour la description seule,
// la saisie portant les montants et la date tels qu'ils sont ; tout autre changement garde le refus d'hier. Sans la
// description dans la saisie (le drapeau baissé, une ligne lue sans ses colonnes), rien ne change.
//
// SUR UNE ÉCHÉANCE RAPPROCHÉE, LA RÈGLE LA PLUS SÛRE QUE LA BASE PERMET : le rapprochement reste — le relevé fait foi, et la
// 2035 compte le mouvement, à sa date et pour son montant (`cotisationsComptees`) ; un rapprochement à la main accepte déjà
// un montant différent (807 € prélevés pour 800 € appelés). Mais rien ne passe qui le rendrait INÉCRIVABLE : des montants
// que `rapprocher_cotisation` refuserait (le sens, le zéro, une CSG-CRDS plus forte que le mouvement) se refusent avant le
// clic, et le geste conseillé est d'annuler le rapprochement dans Banque. Une CSG-CRDS changée en trésorerie change son
// écriture : elle se réécrit DANS LE MÊME GESTE, par la même fonction que « Écrire les N », après la mise à jour — et si
// cette réécriture échoue, l'échéance est modifiée et « Écrire cette échéance » la propose, comme pour toute CSG-CRDS saisie
// après le rapprochement. Une écriture validée ne se remplace plus (les mots de `rapprocher_cotisation`) : refusé avant.
//
// « RÉUNIR » (COT-Q1) : un prélèvement qui paie deux échéances (la mensualité et une régularisation) ne se rapproche que d'une
// (`lignes_bancaires.cotisation_id`) ; rapproché de la mensualité, il la compte pour SON montant, et la régularisation compte
// encore à son échéance — deux fois la même somme dans BK. Avant le rapprochement, les deux échéances deviennent une seule,
// à leur somme, CSG-CRDS comprise. La liaison d'un mouvement à plusieurs échéances demandera une migration, après le MVP.
//
// SES CONDITIONS, et pourquoi :
//   - deux échéances qu'AUCUN MOUVEMENT ne paie : la réunion ne touche alors à aucune écriture (une échéance rapprochée se
//     porte à la somme par « Modifier », qui réécrit son écriture, puis l'autre se retire) ;
//   - ni payées depuis le compte personnel (la base fige leurs montants), ni figées par la validation (elle refuse) ;
//   - DÉFINITIVES : une prévisionnelle est une estimation que l'appel définitif remplace (lib/previsionnelles.ts) — réunie,
//     elle ne se remplacerait plus ;
//   - du MÊME SENS (deux appels, ou deux remboursements) et non nulles ;
//   - leurs CSG-CRDS toutes deux saisies, ou toutes deux non saisies : une saisie et une inconnue donneraient une somme qui
//     se croirait complète ;
//   - DU MÊME ORGANISME : la confirmation le demande au cabinet. Depuis la migration `regularisation_des_cotisations`
//     (en production depuis le 07/11/2026, ligne 27, TNS-Q2), une échéance peut dire son organisme, son année payée et sa nature : deux organismes
//     DITS et différents se refusent (un prélèvement n'en paie qu'un), et l'échéance réunie ne garde de la description que
//     ce que les deux disent à l'identique — une provisionnelle et une régularisation réunies sont une échéance MÊLÉE, que
//     l'estimation de la régularisation dit non décrite plutôt que de la compter d'une seule nature. La part qui régularise
//     l'année d'avant (TNS-Q2-B) : la somme des deux quand la réunie garde leur nature et leur année communes (un même
//     prélèvement les paie, la part reste ce qu'il porte de N − 1), perdue sinon, et la confirmation nomme ce qui se perd.
//     Ces règles suivent les colonnes LUES (une colonne absente de la lecture ne s'écrit pas), pas le drapeau de l'écran.
//
// LA PART « AUTRES IMPÔTS » (EXP58-Q6 ; lib/autresImpotsDesCotisations.ts), le drapeau de sa migration levé, sur une
// échéance LUE avec sa colonne : « Modifier » la saisit comme la CSG-CRDS — une part changée sur une échéance rapprochée
// réécrit son écriture dans le même geste, en trésorerie comme en engagement (elle a sa ligne dans les deux modes) ; figée par
// la validation ou par un paiement personnel, elle ne change plus (la base le refuse, sous les mots de la date ou du
// paiement). « Réunir » additionne les deux parts — une part absente en vaut zéro : ce n'est pas une inconnue, comme une
// CSG-CRDS non saisie, mais une échéance dont toute la somme reste en BK. Le drapeau baissé, ou la colonne absente de la
// lecture, rien ne change.
//
// DEUX ÉCRITURES, PAS TOUT OU RIEN — l'ordre : L'ÉCHÉANCE GARDÉE D'ABORD, portée à la somme ; L'AUTRE ENSUITE, retirée.
// Un échec entre les deux laisse les deux échéances en base, la gardée à la somme : la somme compte deux fois, mais RIEN
// N'EST PERDU, l'écran le montre (les deux lignes, la seconde marquée « à retirer », et un message qui nomme le seul geste
// qui finit le travail, montants compris), et si la page se ferme avant, l'échéance restée, que rien ne paie, compte à son
// échéance : Clôture la liste (« Cotisations comptées à leur échéance ») et la concordance retient la validation. L'ordre
// inverse perdrait, sur le même échec, les montants de l'échéance retirée — une CSG-CRDS que rien ne redirait.

const centimes = (n: number) => Math.round(n * 100)
const auCentime = (n: number) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6
const DATE_CIVILE = /^\d{4}-\d{2}-\d{2}$/

/** Ce qu'une modification ou une réunion écrit sur une échéance. La part « autres impôts » n'y est que lue avec sa colonne. */
export type ValeursDeLEcheance = Pick<CotisationDeclaree, 'echeance' | 'montant_appele' | 'montant_verse' | 'montant_csg_crds' | 'previsionnel'>
  & Partial<DescriptionDeLEcheance> & Pick<CotisationDeclaree, 'montant_autres_impots'>

/** La saisie de la fenêtre « Modifier », telle que tapée. */
export interface SaisieDeLEcheance {
  echeance: string
  appele: string
  verse: string
  csg: string
  previsionnel: boolean
  // L'organisme, l'année payée et la nature (TNS-Q2) : présents seulement sous `REGULARISATION_DES_COTISATIONS_EXPORTEE`, sur
  // une échéance lue avec ses colonnes.
  description?: SaisieDeLaDescription
  // La part « autres impôts » (EXP58-Q6) : présente seulement sous `AUTRES_IMPOTS_DES_COTISATIONS_PREVUS`, sur une échéance lue
  // avec sa colonne.
  autresImpots?: string
}

/** Ce que l'onglet a lu, EN ENTIER, pour juger un geste : sur une lecture partielle, il n'en offre aucun. */
export interface ContexteDesGestes {
  mode: ModeComptable
  plan: PlanComptable
  // La banque de chaque mouvement (MCB5, lib/banqueDuMouvement.ts) : l'écriture réécrite dans le geste s'écrit au 512 du
  // compte bancaire du mouvement qui paie l'échéance ; comptes illisibles, le geste qui la réécrirait se refuse.
  banques: BanquesDuDossier
  // Le mouvement qui paie l'échéance, lu dans un relevé lu en entier ; nul : aucun ne la paie.
  mouvementDe: (c: CotisationDeclaree) => MouvementBancaire | null
  // L'exercice validé qui fige l'échéance — la date du mouvement qui la paie, sinon de son paiement personnel, sinon son
  // échéance —, dit comme la base (`exercice_fige`) ; nul quand elle ne l'est pas.
  figee: (c: CotisationDeclaree) => string | null
  // L'exercice validé qui fige une date, dit comme la base ; nul sinon.
  dateFigee: (date: string) => string | null
  // Le brouillon du dossier, lu en entier : il dit si l'écriture d'un mouvement est validée.
  ecritures: readonly EcritureBrouillon[]
}

export interface RefusDuGeste {
  message: string
  // Un refus qui n'est pas une faute — rien n'a changé — se dit discrètement.
  discret?: boolean
}

/** La saisie pré-remplie d'une échéance, telle qu'elle est en base. */
export function saisieDe(
  c: CotisationDeclaree, avecDescription = REGULARISATION_DES_COTISATIONS_EXPORTEE, avecPart = AUTRES_IMPOTS_DES_COTISATIONS_PREVUS,
): SaisieDeLEcheance {
  // À la virgule (« 120,5 ») : le champ est un texte, que le navigateur ne réécrit plus à la française (relecture du 18/12/2026).
  const texte = (n: number | null) => (n == null ? '' : nombreEnSaisie(n))
  return {
    echeance: c.echeance, appele: texte(c.montant_appele), verse: texte(c.montant_verse), csg: texte(c.montant_csg_crds),
    previsionnel: c.previsionnel,
    ...(avecDescription && lueAvecSaDescription(c) ? { description: saisieDeLaDescription(c) } : {}),
    ...(avecPart && lueAvecSaPart(c) ? { autresImpots: texte(c.montant_autres_impots ?? null) } : {}),
  }
}

/** L'échéance a-t-elle été lue avec sa part « autres impôts » ? Absente de la lecture, la colonne ne s'écrit ni ne se retient. */
export function lueAvecSaPart(c: Pick<CotisationDeclaree, 'montant_autres_impots'>): boolean {
  return c.montant_autres_impots !== undefined
}

/** L'échéance a-t-elle été lue avec les quatre colonnes ? Absentes de la lecture, elles ne s'écrivent ni ne se retiennent. */
export function lueAvecSaDescription(c: Partial<DescriptionDeLEcheance>): boolean {
  return c.organisme !== undefined && c.annee_payee !== undefined && c.nature !== undefined && c.part_regularisation !== undefined
}

type Lu = { ok: true; valeur: number | null } | { ok: false; message: string }

// Un montant tapé : vide, il n'est pas saisi ; sinon un nombre au centime, la virgule admise. Jamais arrondi en silence.
// La lecture du texte est celle de tout champ de nombre (`lib/saisieDecimale.ts` : la virgule ou le point, les espaces des
// milliers, le « € ») ; le centime se juge ici, sous ses mots.
function lireMontant(texte: string, nom: string): Lu {
  const lu = lireUnNombre(texte, PRIX_SIGNE)
  if (lu.etat === 'vide') return { ok: true, valeur: null }
  if (lu.etat === 'refusee') return { ok: false, message: `${nom} n’est pas un montant.` }
  const n = lu.valeur
  if (!auCentime(n)) return { ok: false, message: `${nom} n’est pas au centime.` }
  return { ok: true, valeur: n }
}

function dateValide(texte: string): boolean {
  if (!DATE_CIVILE.test(texte)) return false
  const [a, m, j] = texte.split('-').map(Number)
  const d = new Date(Date.UTC(a, m - 1, j))
  return d.getUTCFullYear() === a && d.getUTCMonth() === m - 1 && d.getUTCDate() === j && a >= 2000
}

/** La saisie lue en valeurs, ou ce qui l'en empêche. */
export function lireLaSaisie(s: SaisieDeLEcheance): { valeurs: ValeursDeLEcheance } | { refus: RefusDuGeste } {
  if (!dateValide(s.echeance)) return { refus: { message: 'L’échéance est à renseigner : une date, à partir de l’an 2000.' } }
  const appele = lireMontant(s.appele, 'Le montant appelé')
  if (!appele.ok) return { refus: { message: appele.message } }
  if (appele.valeur === null) return { refus: { message: 'Le montant appelé est à renseigner.' } }
  const verse = lireMontant(s.verse, 'Le montant versé')
  if (!verse.ok) return { refus: { message: verse.message } }
  const csg = lireMontant(s.csg, 'La CSG-CRDS')
  if (!csg.ok) return { refus: { message: csg.message } }
  const part = s.autresImpots !== undefined ? lireLaPartAutresImpots(s.autresImpots) : null
  if (part && !part.ok) return { refus: { message: part.message } }
  const description = s.description ? lireLaDescription(s.description, s.echeance, appele.valeur) : null
  if (description && 'refus' in description) return { refus: { message: description.refus } }
  return {
    valeurs: {
      echeance: s.echeance, montant_appele: appele.valeur, montant_verse: verse.valeur, montant_csg_crds: csg.valeur,
      previsionnel: s.previsionnel, ...(description ? description.valeurs : {}),
      ...(part?.ok ? { montant_autres_impots: part.valeur } : {}),
    },
  }
}

// Les mots de `garder_paiement_personnel` (migration `paiement_personnel_des_cotisations`), au caractère près.
export function refusDuPaiementPersonnel(datePaiement: string): string {
  return `Cette échéance est payée depuis le compte personnel, le ${formatDate(datePaiement)} : ni ses montants ni son dossier ne changent tant que ce paiement n’est pas retiré.`
}

const natureDu = (m: Pick<MouvementBancaire, 'montant'>) => (m.montant > 0 ? 'remboursement' : 'prélèvement')
const leMouvement = (m: Pick<MouvementBancaire, 'montant' | 'date'>) =>
  `le ${natureDu(m)} du ${formatDate(m.date)} (${formatMoney(Math.abs(m.montant))})`

// L'écriture validée d'un mouvement — celle que `rapprocher_cotisation` ne remplace plus : ses lignes propres (ni pièce, ni
// facture, ni encaissement) qui ne sont plus « proposée ».
function ecritureValideeDu(ligne: Pick<MouvementBancaire, 'id'>, ecritures: readonly EcritureBrouillon[]): boolean {
  return ecritures.some((e) => e.ligne_bancaire_id === ligne.id && e.piece_id == null && e.facture_id == null
    && e.encaissement_id == null && e.statut !== 'proposee')
}

const memesValeurs = (c: CotisationDeclaree, v: ValeursDeLEcheance) =>
  c.echeance === v.echeance && c.montant_appele === v.montant_appele && c.montant_verse === v.montant_verse
  && c.montant_csg_crds === v.montant_csg_crds && c.previsionnel === v.previsionnel && !descriptionChangee(c, v) && !partChangee(c, v)

// La part « autres impôts » saisie a-t-elle changé ? Seulement si la saisie la porte (le drapeau levé, la colonne lue).
const partChangee = (c: CotisationDeclaree, v: ValeursDeLEcheance) =>
  v.montant_autres_impots !== undefined && !memePart(v.montant_autres_impots, c.montant_autres_impots)

const descriptionChangee = (c: CotisationDeclaree, v: ValeursDeLEcheance) =>
  (v.organisme !== undefined && v.organisme !== c.organisme) || (v.annee_payee !== undefined && v.annee_payee !== c.annee_payee)
  || (v.nature !== undefined && v.nature !== c.nature)
  || (v.part_regularisation !== undefined && memePart(v.part_regularisation, c.part_regularisation) === false)

// Deux parts au centime près (une lue de la base, « 150.00 », une tapée, 150) ; nulle et absente se valent ici.
const memePart = (a: number | null | undefined, b: number | null | undefined) =>
  (a ?? null) === null ? (b ?? null) === null : (b ?? null) !== null && centimes(a as number) === centimes(b as number)

export type JugementDeLaModification =
  | { refus: RefusDuGeste }
  | {
    valeurs: ValeursDeLEcheance
    // Ce que le geste change, dit avant le clic : au rapprochement, à ce que la 2035 compte, à la CSG-CRDS.
    effets: string[]
    // L'écriture que la base réécrira dans le même geste (une échéance rapprochée dont la CSG-CRDS change en trésorerie),
    // avec le mouvement qui la porte ; nulle quand l'écriture ne change pas.
    reecriture: { ligne: MouvementBancaire; ecritures: LigneEcritureMouvement[] } | null
  }

// JUGER UNE MODIFICATION, sur la saisie TELLE QU'ELLE PARTIRAIT : d'abord ce que la base refuse, sous ses mots, puis ce qui
// rendrait le rapprochement inécrivable, puis ce que le geste change.
export function jugerLaModification(
  c: CotisationDeclaree, saisie: SaisieDeLEcheance, ctx: ContexteDesGestes,
): JugementDeLaModification {
  const verrou = ceQuiFigeLEcheance(c, ctx)
  if (verrou) return jugerLaDescriptionSeule(c, saisie, verrou)
  const lue = lireLaSaisie(saisie)
  if ('refus' in lue) return lue
  const v = lue.valeurs
  if (memesValeurs(c, v)) return { refus: { message: 'Rien n’a changé.', discret: true } }

  const mouvement = ctx.mouvementDe(c)
  // Une date d'un exercice figé : la base la refuse à une échéance que rien ne paie ; payée par un mouvement, elle
  // l'accepterait, mais l'échéance y compterait si ce rapprochement était un jour annulé — refusée de même, sous les mêmes mots.
  const dateNeuve = v.echeance !== c.echeance ? ctx.dateFigee(v.echeance) : null
  if (dateNeuve) return { refus: { message: `${dateNeuve} : une échéance ne s’y ajoute plus.` } }

  const montant = montantDeLEcheance(v)
  const apres = { ...c, ...v }
  const refusDesMontants = refusDesMontantsDeLEcheance(apres, ctx.mode)
  if (refusDesMontants) return { refus: { message: refusDesMontants } }
  const part = autresImpotsDeLEcriture(apres)

  const effets: string[] = []
  let reecriture: { ligne: MouvementBancaire; ecritures: LigneEcritureMouvement[] } | null = null
  if (mouvement) {
    const refus = refusRapprochementCotisation(mouvement, apres, ctx.mode)
    if (refus) {
      return {
        refus: {
          message: `${refus} ${majuscule(leMouvement(mouvement))}, qui la paie, ne pourrait plus s’écrire : gardez des montants qu’il accepte, ou annulez d’abord ce rapprochement dans l’onglet Banque.`,
        },
      }
    }
    const duMouvement = planDuMouvement(ctx.plan, mouvement, ctx.banques)
    if ('refus' in duMouvement) return { refus: { message: duMouvement.refus } }
    const avant = ecritureDeLaCotisation(mouvement, c, ctx.mode, duMouvement.plan)
    const ecritureApres = ecritureDeLaCotisation(mouvement, apres, ctx.mode, duMouvement.plan)
    const change = JSON.stringify(avant.map(({ compte, sens, montant: m }) => [compte, sens, m]))
      !== JSON.stringify(ecritureApres.map(({ compte, sens, montant: m }) => [compte, sens, m]))
    if (change && ecritureValideeDu(mouvement, ctx.ecritures)) {
      return { refus: { message: 'L’écriture de ce mouvement est validée : elle ne se remplace plus.' } }
    }
    effets.push(`${majuscule(leMouvement(mouvement))}, qui la paie, reste rapproché : la 2035 la compte toujours à cette date, pour ce montant.`)
    if (centimes(Math.abs(montant)) !== centimes(Math.abs(mouvement.montant))) {
      effets.push(`Son montant (${formatMoney(Math.abs(montant))}) ne correspond pas à ce ${natureDu(mouvement)} : vérifiez qu’il la paie bien, sinon annulez ce rapprochement dans l’onglet Banque.`)
    }
    if (change) {
      const csg = csgDeLEcriture(v, ctx.mode)
      const net = (centimes(Math.abs(mouvement.montant)) - centimes(csg) - centimes(part)) / 100
      effets.push(
        `Son écriture est réécrite dans le même geste : ${formatMoney(net)} au ${ctx.plan.cotisations_exploitant}`
        + (csg > 0 ? `, ${formatMoney(csg)} de CSG-CRDS au ${ctx.plan.exploitant}` : '')
        + (part > 0 ? `, ${formatMoney(part)} d’autres impôts au ${compteDesAutresImpots(ctx.plan)}` : '')
        + ', face à la banque.',
      )
      reecriture = { ligne: mouvement, ecritures: ecritureApres }
    } else if (ctx.mode === 'engagement' && c.montant_csg_crds !== v.montant_csg_crds) {
      effets.push(`Son écriture ne change pas : en engagement, la CSG-CRDS reste au ${ctx.plan.cotisations_exploitant}.`)
    }
  } else {
    effets.push(`Aucun mouvement ne la paie : elle compte à son échéance, le ${formatDate(v.echeance)}, pour ${formatMoney(montant)}, tant qu’aucun paiement ne la date.`)
  }

  if (descriptionChangee(c, v)) {
    effets.push(`Elle se dit désormais : ${descriptionDite({ ...c, ...v })} — l’estimation de la régularisation la lit ainsi.`)
  }
  if (partChangee(c, v)) {
    effets.push(part > 0
      ? `Sa part « autres impôts » (${formatMoney(part)}) sort de BK et entre en BS, au ${compteDesAutresImpots(ctx.plan)}.`
      : 'Sans part « autres impôts », toute l’échéance reste en BK.')
  }
  if (c.montant_csg_crds !== v.montant_csg_crds) {
    if (v.montant_csg_crds === null) {
      effets.push('Sans CSG-CRDS saisie, l’échéance est « sans ventilation » : la 2035 ne sort rien d’elle de BK, et la Clôture la cite parmi les cotisations dont la CSG-CRDS n’est pas saisie.')
    } else if (v.montant_csg_crds === 0) {
      effets.push('Une CSG-CRDS de 0 € dit que l’organisme n’en prélève pas : l’échéance n’est plus « sans ventilation ».')
    } else {
      effets.push(`Sa CSG-CRDS (${formatMoney(Math.abs(v.montant_csg_crds))}) sort de BK, et sa part déductible entre en BV.`)
    }
  }
  return { valeurs: v, effets, reecriture }
}

/**
 * CE QUE LES MONTANTS D'UNE ÉCHÉANCE NE PEUVENT PAS PORTER, sur l'échéance telle qu'elle partirait — « Modifier » comme
 * « Ajouter » (relecture adverse du 28/11/2026 : l'ajout acceptait une CSG-CRDS plus forte que l'échéance, que « Modifier »
 * refusait et que `rapprocher_cotisation` refuse au rapprochement). Une CSG-CRDS qui dépasse l'échéance ; la part « autres
 * impôts », avec la CSG-CRDS que l'écriture sépare (en trésorerie), qui la dépasse : la base la refuserait au paiement, et
 * l'écriture n'aurait plus de cotisation à porter. Nul quand rien ne s'y oppose.
 */
export function refusDesMontantsDeLEcheance(
  v: Pick<CotisationDeclaree, 'montant_appele' | 'montant_verse' | 'montant_csg_crds'> & Partial<Pick<CotisationDeclaree, 'montant_autres_impots'>>,
  mode: ModeComptable,
): string | null {
  const montant = montantDeLEcheance(v)
  if (v.montant_csg_crds != null && centimes(Math.abs(v.montant_csg_crds)) > centimes(Math.abs(montant))) {
    // Un versé de 0 € (une mensualité couverte par un crédit, COT-Q3) : la CSG-CRDS de l'appel n'est pas prélevée — le remède
    // se dit, plutôt que « dépasse le montant de l'échéance (0 €) » (relecture adverse du 12/12/2026).
    if (centimes(montant) === 0) {
      return `L’échéance pèse ${formatMoney(0)} : sa CSG-CRDS (${formatMoney(Math.abs(v.montant_csg_crds))}) ne peut être que de 0 — posez-la à 0.`
    }
    return `La CSG-CRDS (${formatMoney(Math.abs(v.montant_csg_crds))}) dépasse le montant de l’échéance (${formatMoney(Math.abs(montant))}).`
  }
  const part = autresImpotsDeLEcriture({ montant_autres_impots: v.montant_autres_impots ?? null })
  if (part > 0 && centimes(csgDeLEcriture(v, mode)) + centimes(part) > centimes(Math.abs(montant))) {
    return `La part « autres impôts » (${formatMoney(part)})${csgDeLEcriture(v, mode) > 0 ? ', avec la CSG-CRDS,' : ''} dépasse le montant de l’échéance (${formatMoney(Math.abs(montant))}).`
  }
  return null
}

/**
 * Ce qui fige les montants et la date d'une échéance, dit sous les mots de la base : l'exercice validé, ou son paiement
 * depuis le compte personnel ; nul quand rien ne les fige.
 */
export function ceQuiFigeLEcheance(c: CotisationDeclaree, ctx: ContexteDesGestes): { refus: string; effet: string } | null {
  const figee = ctx.figee(c)
  if (figee) {
    return {
      refus: `${figee} : cette échéance ne change plus.`,
      effet: `${figee} : ses montants et sa date restent figés ; sa description seule change, que ni la 2035 ni l’exercice validé ne lisent.`,
    }
  }
  // Les montants seuls sont gardés par la base ; la date non, mais l'écriture du paiement porte la date de l'échéance dans
  // son libellé : changée, elle serait « à reprendre ». Le paiement se retire d'abord, dans les deux cas.
  if (c.paiement_personnel_le) {
    return {
      refus: `${refusDuPaiementPersonnel(c.paiement_personnel_le)} Retirez d’abord ce paiement.`,
      effet: `Elle est payée depuis le compte personnel, le ${formatDate(c.paiement_personnel_le)} : ses montants et sa date restent ceux de ce paiement ; sa description seule change, que son écriture ne lit pas.`,
    }
  }
  return null
}

/**
 * POURQUOI « RETIRER » NE PASSERAIT PAS, sous les mots de la base ; nul sinon (relecture adverse du 02/12/2026).
 * `supprimer_echeance_cotisation` défait d'abord le rapprochement, PUIS supprime : `garder_cotisation_valide` juge alors la
 * suppression à la date propre de l'échéance (son paiement personnel, sinon son échéance), le mouvement n'étant plus là. Une
 * échéance du 31/12 d'un exercice validé, payée par le prélèvement du 3 janvier suivant, n'est pas figée (`figee` lit la date
 * du mouvement) — « Modifier » lui reste —, mais son retrait se refusait APRÈS le clic : retirée, elle serait revenue à sa date,
 * dans l'exercice validé. Le refus se dit désormais avant.
 */
export function refusDuRetrait(c: CotisationDeclaree, ctx: Pick<ContexteDesGestes, 'figee' | 'dateFigee' | 'mouvementDe'>): string | null {
  const figee = ctx.figee(c)
  if (figee) return `${figee} : cette échéance ne se supprime plus.`
  const mouvement = ctx.mouvementDe(c)
  const propre = mouvement ? ctx.dateFigee(c.paiement_personnel_le ?? c.echeance) : null
  if (mouvement && propre) {
    return `${propre} : cette échéance ne se supprime plus. Datée du ${formatDate(c.echeance)}, elle compte dans l’exercice ouvert par `
      + `${leMouvement(mouvement)}, qui la paie ; retirée, elle reviendrait à sa date, dans l’exercice validé.`
  }
  return null
}

/**
 * L'ÉCHÉANCE QUI CHANGERAIT D'EXERCICE DE COMPTE (COTISR-Q1 (B), écrite sur la recommandation le 02/12/2026) : dit avant le
 * clic, jamais refusé. Une échéance se compte à la date du mouvement qui la paie, sinon à sa date propre (son échéance ; une
 * échéance payée depuis le compte personnel ne se rapproche d'aucun mouvement, elle n'est pas concernée). Datée d'un exercice
 * validé, elle y compte tant que rien ne la paie : la rapprocher, dans l'onglet Banque, d'un mouvement d'un exercice ouvert la fait
 * passer dans l'exercice de ce mouvement ; payée ainsi, défaire ce rapprochement la ramène dans l'exercice validé, où elle ne se
 * supprime plus (`refusDuRetrait`). La base accepte les deux gestes ; l'onglet Cotisations le dit sur la ligne, et la fiche d'un
 * mouvement de l'onglet Banque à côté de l'échéance proposée ou choisie avant « Associer », et sous l'échéance rapprochée avant
 * « Annuler le rapprochement » (suite du 02/12/2026, sur le contexte d'`exercicesDesEcheances`). Nul quand la
 * date propre est d'un exercice ouvert, ou que le mouvement qui la paie est lui-même d'un exercice validé (rien ne s'y défait).
 */
export function avisDuChangementDExercice(
  c: CotisationDeclaree, ctx: Pick<ContexteDesGestes, 'figee' | 'dateFigee' | 'mouvementDe'>,
): string | null {
  if (c.paiement_personnel_le) return null
  const propre = ctx.dateFigee(c.echeance)
  if (!propre) return null
  const mouvement = ctx.mouvementDe(c)
  if (mouvement === null) {
    return `${propre} : datée du ${formatDate(c.echeance)}, cette échéance y compte. Rapprochée dans l’onglet Banque d’un mouvement `
      + 'd’un exercice ouvert, elle changera d’exercice de compte et comptera à la date de ce mouvement ; ce rapprochement défait, '
      + 'elle reviendra dans l’exercice validé et ne se supprimera plus.'
  }
  if (ctx.figee(c)) return null
  return `${propre} : datée du ${formatDate(c.echeance)}, cette échéance compte pourtant dans l’exercice ouvert du ${natureDu(mouvement)} `
    + `du ${formatDate(mouvement.date)} (${formatMoney(Math.abs(mouvement.montant))}), `
    + 'qui la paie. Ce rapprochement défait dans l’onglet Banque, elle reviendra dans l’exercice validé et ne se supprimera plus.'
}

/**
 * LES EXERCICES D'UNE ÉCHÉANCE, tels que la base les lit (`garder_cotisation_valide`), écrits une fois pour les deux onglets
 * qui les disent (COTISR-Q1, suite du 02/12/2026) : l'onglet Cotisations et la fiche d'un mouvement de l'onglet Banque. Une
 * échéance est figée à la date du mouvement qui la paie, sinon de son paiement depuis le compte personnel, sinon à son
 * échéance. `mouvementDe` : le mouvement qui la paie, lu dans un relevé lu en entier ; nul, aucun ne la paie.
 */
export function exercicesDesEcheances(
  mouvementDe: (c: CotisationDeclaree) => MouvementBancaire | null, anneesValidees: readonly number[],
): Pick<ContexteDesGestes, 'figee' | 'dateFigee' | 'mouvementDe'> {
  const figeeLe = (date: string) => dateFigee(date, anneesValidees)
  return {
    mouvementDe,
    dateFigee: figeeLe,
    figee: (c) => figeeLe(mouvementDe(c)?.date ?? c.paiement_personnel_le ?? c.echeance),
  }
}

// Une échéance figée ou payée depuis le compte personnel : sa description seule change, la saisie portant ses montants,
// sa date et son marqueur tels qu'ils sont. Tout le reste garde le refus d'hier, sous les mots de la base.
function jugerLaDescriptionSeule(
  c: CotisationDeclaree, saisie: SaisieDeLEcheance, verrou: { refus: string; effet: string },
): JugementDeLaModification {
  if (!saisie.description) return { refus: { message: verrou.refus } }
  const reste = lireLaSaisie({ ...saisie, description: undefined })
  if ('refus' in reste || !memesValeurs(c, reste.valeurs)) return { refus: { message: verrou.refus } }
  const description = lireLaDescription(saisie.description, c.echeance, c.montant_appele)
  if ('refus' in description) return { refus: { message: description.refus } }
  const v: ValeursDeLEcheance = { ...reste.valeurs, ...description.valeurs }
  if (!descriptionChangee(c, v)) return { refus: { message: 'Rien n’a changé.', discret: true } }
  return {
    valeurs: v,
    effets: [verrou.effet, `Elle se dit désormais : ${descriptionDite({ ...c, ...v })} — l’estimation de la régularisation la lit ainsi.`],
    reecriture: null,
  }
}

function majuscule(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

// ── Réunir ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Pourquoi cette échéance ne se réunit pas, ou rien. */
export function raisonDeNePasReunir(c: CotisationDeclaree, ctx: ContexteDesGestes): string | null {
  const figee = ctx.figee(c)
  if (figee) return `${figee} : cette échéance ne change plus.`
  if (c.paiement_personnel_le) return refusDuPaiementPersonnel(c.paiement_personnel_le)
  const mouvement = ctx.mouvementDe(c)
  if (mouvement) {
    return `Elle est rapprochée du ${natureDu(mouvement)} du ${formatDate(mouvement.date)} : une échéance rapprochée ne se réunit pas — portez-la à la somme avec « Modifier », puis retirez l’autre.`
  }
  if (c.previsionnel) return 'Une échéance prévisionnelle ne se réunit pas : l’appel définitif la remplace d’abord.'
  if (montantDeLEcheance(c) === 0) return 'Une échéance de zéro euro n’a rien à réunir.'
  return null
}

const sens = (c: CotisationDeclaree) => Math.sign(montantDeLEcheance(c))

/** Les échéances qu'on peut réunir à celle-ci : chacune réunissable, du même sens. */
export function candidatesALaReunion(
  gardee: CotisationDeclaree, cotisations: readonly CotisationDeclaree[], ctx: ContexteDesGestes,
): CotisationDeclaree[] {
  if (raisonDeNePasReunir(gardee, ctx) !== null) return []
  return cotisations.filter((c) => c.id !== gardee.id && raisonDeNePasReunir(c, ctx) === null && sens(c) === sens(gardee))
}

/** Pourquoi ces deux échéances ne se réunissent pas, ou rien : la seconde est celle qui se retire. */
export function refusDeLaReunion(gardee: CotisationDeclaree, retiree: CotisationDeclaree, ctx: ContexteDesGestes): string | null {
  if (gardee.id === retiree.id) return 'Une échéance ne se réunit pas à elle-même.'
  for (const c of [gardee, retiree]) {
    const raison = raisonDeNePasReunir(c, ctx)
    if (raison) return `L’échéance du ${formatDate(c.echeance)} : ${raison}`
  }
  if (sens(gardee) !== sens(retiree)) return 'Un appel et un remboursement ne se réunissent pas.'
  for (const c of [gardee, retiree]) {
    if (![c.montant_appele, c.montant_verse, c.montant_csg_crds, c.montant_autres_impots].every((m) => m == null || auCentime(m))) {
      return `Les montants de l’échéance du ${formatDate(c.echeance)} ne sont pas au centime : corrigez-les avec « Modifier ».`
    }
  }
  if (gardee.organisme != null && retiree.organisme != null && gardee.organisme !== retiree.organisme) {
    return `Ces deux échéances ne viennent pas du même organisme (${descriptionDite({ organisme: gardee.organisme })}, ${descriptionDite({ organisme: retiree.organisme })}) : un prélèvement n’en paie qu’un.`
  }
  if ((gardee.montant_csg_crds == null) !== (retiree.montant_csg_crds == null)) {
    const sans = gardee.montant_csg_crds == null ? gardee : retiree
    return `La CSG-CRDS de l’échéance du ${formatDate(sans.echeance)} n’est pas saisie : saisissez-la avec « Modifier » (0 si l’organisme n’en prélève pas), puis réunissez.`
  }
  // La part réunie sous la borne de la base (`cotisations_declarees_part_regularisation_bornee`) : la somme de deux parts
  // de même signe que leurs appels y reste ; un appel et un versé de signes contraires pourraient l'en faire sortir.
  const reunies = valeursReunies(gardee, retiree)
  if (reunies.part_regularisation != null && Math.abs(centimes(reunies.part_regularisation)) > Math.abs(centimes(reunies.montant_appele))) {
    return `La part de régularisation réunie (${formatMoney(Math.abs(reunies.part_regularisation))}) dépasserait le montant appelé réuni (${formatMoney(Math.abs(reunies.montant_appele))}) : corrigez les parts avec « Modifier », puis réunissez.`
  }
  return null
}

/** Les montants de l'échéance gardée une fois réunie : les sommes, en centimes. Sa date reste la sienne. */
export function valeursReunies(gardee: CotisationDeclaree, retiree: CotisationDeclaree): ValeursDeLEcheance {
  const somme = (a: number, b: number) => (centimes(a) + centimes(b)) / 100
  return {
    echeance: gardee.echeance,
    montant_appele: somme(gardee.montant_appele, retiree.montant_appele),
    // Un versé saisi sur l'une seulement : la somme de ce que chacune pèse (le versé, sinon l'appelé).
    montant_verse: gardee.montant_verse == null && retiree.montant_verse == null
      ? null
      : somme(montantDeLEcheance(gardee), montantDeLEcheance(retiree)),
    montant_csg_crds: gardee.montant_csg_crds == null || retiree.montant_csg_crds == null
      ? null
      : somme(Math.abs(gardee.montant_csg_crds), Math.abs(retiree.montant_csg_crds)),
    previsionnel: false,
    ...descriptionReunie(gardee, retiree),
    ...partReunie(gardee, retiree),
  }
}

/**
 * La part « autres impôts » de l'échéance réunie (EXP58-Q6) : la somme des deux, une part absente valant zéro (toute la somme
 * de cette échéance restait en BK) ; nulle quand la somme l'est ; rien si l'une est lue sans la colonne.
 */
export function partReunie(gardee: CotisationDeclaree, retiree: CotisationDeclaree): Pick<CotisationDeclaree, 'montant_autres_impots'> {
  if (!lueAvecSaPart(gardee) || !lueAvecSaPart(retiree)) return {}
  const somme = centimes(Math.abs(gardee.montant_autres_impots ?? 0)) + centimes(Math.abs(retiree.montant_autres_impots ?? 0))
  return { montant_autres_impots: somme === 0 ? null : somme / 100 }
}

/**
 * La description de l'échéance réunie : ce que les deux disent à l'identique, le reste nul ; rien si l'une est lue sans.
 * La part qui régularise l'année d'avant (TNS-Q2-B) : la somme des deux, quand la réunie garde une nature qui en porte et
 * une année — les deux disent alors la même année d'avant ; nulle sinon (et une somme de zéro ne se dit pas).
 */
export function descriptionReunie(gardee: CotisationDeclaree, retiree: CotisationDeclaree): Partial<DescriptionDeLEcheance> {
  if (!lueAvecSaDescription(gardee) || !lueAvecSaDescription(retiree)) return {}
  const commun = <T>(a: T | null | undefined, b: T | null | undefined): T | null => (a != null && a === b ? a : null)
  const nature = commun(gardee.nature, retiree.nature)
  const anneePayee = commun(gardee.annee_payee, retiree.annee_payee)
  const somme = centimes(gardee.part_regularisation ?? 0) + centimes(retiree.part_regularisation ?? 0)
  return {
    organisme: commun(gardee.organisme, retiree.organisme),
    annee_payee: anneePayee,
    nature,
    part_regularisation: nature !== null && NATURES_A_PART.includes(nature) && anneePayee !== null && somme !== 0 ? somme / 100 : null,
  }
}

function montantsDits(v: Pick<CotisationDeclaree, 'montant_appele' | 'montant_verse' | 'montant_csg_crds' | 'montant_autres_impots'>): string {
  return `${formatMoney(v.montant_appele)} appelés`
    + (v.montant_verse != null ? `, ${formatMoney(v.montant_verse)} versés` : '')
    + (v.montant_csg_crds != null ? `, dont ${formatMoney(Math.abs(v.montant_csg_crds))} de CSG-CRDS` : ', CSG-CRDS non saisie')
    + (v.montant_autres_impots != null ? `, et ${formatMoney(Math.abs(v.montant_autres_impots))} d’autres impôts` : '')
}

/** L'avis rattaché à une échéance qui part (`on delete set null`) : la réunion et « Retirer » le nomment par la même phrase
 * (scen-cotisations-annee#1, sql-echeances#1 : la 215 affirme que la confirmation du retrait le nomme). */
export function avisRedevenuNonRattache(nomDuFichier: string): string {
  return `Son avis « ${nomDuFichier} » redevient non rattaché.`
}

/** La confirmation de la réunion : ce qui reste, à quelle date, pour quels montants, et ce qui part. */
export function confirmationDeLaReunion(
  gardee: CotisationDeclaree, retiree: CotisationDeclaree, avisDeLaRetiree: string | null,
): string {
  const v = valeursReunies(gardee, retiree)
  const decrite = { ...gardee, ...descriptionReunie(gardee, retiree) }
  // Ce que la gardée perd de sa description (TNS-Q2) : ce que les deux ne disent pas à l'identique, nommé avant le clic.
  const perdue = lueAvecSaDescription(gardee) && descriptionChangee(gardee, decrite)
    ? ` Sa description « ${descriptionDite(gardee)} » devient « ${descriptionDite(decrite)} » : seul reste ce que les deux disent à l’identique.`
    : ''
  // La part de l'autre, perdue avec elle (TNS-Q2-B) : la réunie n'en porte aucune, et la retirée en disait une.
  const partPerdue = lueAvecSaDescription(retiree) && retiree.part_regularisation != null && decrite.part_regularisation == null
    ? ` La part de celle du ${formatDate(retiree.echeance)} (« ${partDite(retiree.part_regularisation, retiree.annee_payee ?? null)} ») ne se garde pas : l’échéance réunie n’en porte aucune.`
    : ''
  // L'organisme dit des deux côtés, et le même (deux organismes dits et différents se refusent) : l'application le connaît.
  const organisme = gardee.organisme != null && gardee.organisme === retiree.organisme
    ? ` Toutes deux disent ${descriptionDite({ organisme: gardee.organisme })} : ne les réunissez que si un même prélèvement les paie.`
    : ' Ne réunissez que deux échéances d’un même organisme qu’un même prélèvement paie : l’application ne connaît pas l’organisme d’une échéance.'
  return `L’échéance du ${formatDate(gardee.echeance)} est gardée, à sa date, et portée à ${montantsDits(v)}.${perdue}${partPerdue} `
    + `Celle du ${formatDate(retiree.echeance)} (${montantsDits(retiree)}) est retirée : aucun mouvement ne la paie.`
    + (avisDeLaRetiree ? ` ${avisRedevenuNonRattache(avisDeLaRetiree)}` : '')
    + organisme
}

/**
 * L'ÉCHÉANCE A-T-ELLE CHANGÉ DEPUIS QUE L'ONGLET L'A LUE ? (relecture adverse du 12/12/2026) La seconde écriture de « Réunir »
 * passe par `supprimer_echeance_cotisation`, qui ne prend pas de version : l'échéance à retirer se relit d'abord, et se compare
 * ici sur ce que la mise à jour de la gardée retient (`mettreAJourLEcheance` de l'onglet) — ses montants, sa date, son marqueur, son
 * paiement personnel, et la description et la part « autres impôts » quand la lecture les portait. `relue` nulle : partie.
 */
export function changeeDepuisSaLecture(lue: CotisationDeclaree, relue: CotisationDeclaree | null): boolean {
  if (relue === null) return true
  const meme = (a: unknown, b: unknown) => (a ?? null) === (b ?? null)
  const champs: (keyof CotisationDeclaree)[] = [
    'echeance', 'montant_appele', 'montant_verse', 'montant_csg_crds', 'previsionnel', 'paiement_personnel_le',
    ...(lueAvecSaDescription(lue) ? ['organisme', 'annee_payee', 'nature', 'part_regularisation'] as const : []),
    ...(lueAvecSaPart(lue) ? ['montant_autres_impots'] as const : []),
  ]
  return champs.some((champ) => !meme(lue[champ], relue[champ]))
}

/** Une réunion arrêtée entre ses deux écritures : la gardée porte la somme, l'autre est restée. */
export interface ReunionInachevee {
  // Telle qu'elle était lue AVANT la réunion : la somme qu'elle porte désormais se recalcule (`valeursReunies`).
  gardee: CotisationDeclaree
  retiree: CotisationDeclaree
  raison: string
}

/** Ce que l'écran dit d'une réunion inachevée : l'état, et le seul geste qui la finit, montants compris. */
export function reunionInacheveeDite(r: ReunionInachevee): string {
  const v = valeursReunies(r.gardee, r.retiree)
  const poids = formatMoney(Math.abs(montantDeLEcheance(r.retiree)))
  // Une connexion coupée (relecture adverse du 12/12/2026) : le retrait a pu aboutir sans que sa réponse revienne ; jamais « n’a pas
  // pu être retirée ».
  const issue = r.raison === CONNEXION_COUPEE
    ? `est toujours là : la connexion à internet s’est coupée avant la réponse sur son retrait, qui est peut-être fait. `
      + 'Relisez la liste une fois le réseau revenu. '
    : `n’a pas pu être retirée : ${r.raison}. `
  return `Réunion inachevée : l’échéance du ${formatDate(r.gardee.echeance)} porte déjà ${montantsDits(v)}, mais celle du `
    + `${formatDate(r.retiree.echeance)} (${montantsDits(r.retiree)}) ${issue}`
    + `Tant qu’elle reste, ses ${poids} comptent deux fois. Retirez l’échéance du ${formatDate(r.retiree.echeance)} pour finir.`
}
