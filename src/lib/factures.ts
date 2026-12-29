import { supabase } from './supabase'
import { formatDate, formatMoney } from './format'
import { accorder, forme } from './pluriel'
import { dejaCredite } from './montantsFacture'
import { clesDeLaRemise, totauxRemises } from './remiseParLigne'
import { crediteDeLOrigine, refusDeLaReprise, type LectureDeLaRepriseDeLOrigine } from './avoirDUneFactureReprise'
import { estUneVente } from './facturesReprises'
import { REFUS_SANS_NUMERO_AU_PLAFOND_D_UN_AVOIR_EN_BASE, laFactureDuPlafondDUnAvoir } from './factureRepriseSansSonNumero'

export { dejaCredite }
import { mentionTva } from './statutTva'
import { PHRASE_DE_RETARD } from './mentionsFacture'
import type { ArticleExoneration, FactureEmise, FactureLigne, NatureArticle, StatutTva, UniteArticle } from './types'

// Mentions légales par défaut, proposées à la création d'une facture puis librement modifiables avant
// validation — un point de départ raisonnable, pas une garantie de conformité exhaustive : la
// réglementation dépend du statut exact du client (professionnel/particulier, régime de TVA...), à
// ajuster au cas par cas par le cabinet, comme le reste de ce que l'appli propose sans jamais figer.
// La mention de TVA suit le STATUT du dossier (lib/statutTva.ts) : la franchise cite l'art. 293 B, une
// exonération l'article qui exonère. Elle proposait la franchise à tout dossier non assujetti, donc à un
// dossier de soins exonérés — c'était faux, et c'est le défaut qui a fait naître ce statut (ligne 28.5).
// Les conditions de retard (A7B-Q2, réponse du cabinet du 30/10/2026, relue le 31/10/2026) : quand les paramètres de
// facturation en vigueur les disent — une facture figée à une entreprise imprime de leurs colonnes leurs pénalités et
// l'indemnité forfaitaire, et la phrase y mettrait un second taux —, ou que le client est un particulier, à qui les art.
// L441-10 et D441-5 du code de commerce ne s'appliquent pas (FACT-Q1 (B), 27/11/2026 : avec ou sans paramètres), la mention
// ne garde que la TVA. Sinon — sans paramètres ou sans leur texte des pénalités pour une entreprise, un client « à
// préciser » —, la phrase d'hier : une facture à une entreprise sans
// aucun taux de pénalités serait incomplète (C. com., art. L441-9, I). L'appelant le décide (`sansPhraseDeRetard`,
// lib/mentionsFigeesVue.ts), sur ce qu'il a lu ; sans valeur par défaut.
export function mentionsLegalesParDefaut(statut: StatutTva | null, article: ArticleExoneration | null, sansPhraseDeRetard: boolean): string {
  const lignes: string[] = []
  const mention = mentionTva(statut, article)
  if (mention) lignes.push(mention)
  if (!sansPhraseDeRetard) lignes.push(PHRASE_DE_RETARD)
  return lignes.join('\n')
}

// Le calcul des montants vit à part (montantsFacture.ts), sans le client Supabase : le générateur de la facture
// électronique (factureCii.ts) en a besoin, et un module de calcul ne l'importe jamais (CLAUDE.md).
export { calculerLigne, calculerTotaux, type LigneCalculee } from './montantsFacture'

export interface LigneAEnregistrer {
  designation: string
  quantite: number
  prix_unitaire_ht: number
  taux_tva: number
  // La remise de la ligne et son motif (RL3 ; lib/remiseParLigne.ts), quand l'écran l'offre (`REMISES_DES_LIGNES_PREVUES` levé) :
  // absents, la ligne d'hier, au caractère près.
  remise_centimes?: number | null
  remise_motif?: string | null
}

// Ce qui part d'une saisie : une ligne porte une désignation et une quantité positive. Une ligne qui n'en porte pas est
// écartée, et COMPTÉE quand elle porte quelque chose — une désignation, un prix : une remise saisie en quantité
// négative, ou un montant dont on a oublié la désignation, ne doit pas disparaître sans un mot. Une ligne neuve laissée
// vide ne compte pas.
export function lignesSaisies<T extends LigneAEnregistrer>(lignes: T[]): { valides: T[]; ecartees: number } {
  const part = (l: T) => l.designation.trim() !== '' && l.quantite > 0
  return {
    valides: lignes.filter(part),
    ecartees: lignes.filter((l) => !part(l) && (l.designation.trim() !== '' || l.prix_unitaire_ht !== 0)).length,
  }
}

// Enregistre l'en-tête, remplace les lignes et, si demandé, attribue le numéro et valide — le tout
// dans une seule transaction côté base (`enregistrer_facture`). Ces opérations étaient auparavant
// trois à cinq allers-retours indépendants : un échec au milieu laissait la facture à mi-chemin,
// lignes doublées ou numéro consommé sans être posé.
//
// Le numéro — F<année>-<numéro sur 4 chiffres> pour une facture, A<année>-<numéro> pour un avoir, deux séries
// indépendantes et chacune sans trou — est attribué par la base, dans la transaction qui valide, sur l'année de la
// date d'ÉMISSION : un document daté de décembre et validé en janvier reste dans la suite de son année. Son format
// vit côté base (`numero_facture_formate`) et nulle part ici.
//
// Les montants de l'en-tête sont ceux des lignes ENVOYÉES, jamais d'un autre jeu : la base les stocke tels quels
// (CLAUDE.md, « ce qui est déjà testé en TypeScript n'est pas réécrit en SQL »), donc un total calculé sur des
// lignes qu'on n'envoie pas ferait une facture dont l'en-tête contredit les lignes.
export async function enregistrerFacture(
  dossierId: string,
  factureId: string | null,
  entete: Record<string, unknown>,
  lignes: LigneAEnregistrer[],
  valider: boolean,
): Promise<{ id: string; numero: string | null }> {
  const { data, error } = await supabase.rpc('enregistrer_facture', {
    p_dossier_id: dossierId, p_facture_id: factureId, p_facture: entete, p_lignes: lignes, p_valider: valider,
  })
  if (error) throw new Error(error.message)
  const ligne = (data as { facture_id: string; numero: string | null }[] | null)?.[0]
  if (!ligne) throw new Error("L'enregistrement de la facture n'a rien renvoyé.")
  return { id: ligne.facture_id, numero: ligne.numero }
}

// ── L'AVOIR ─────────────────────────────────────────────────────────────────────────────────────────────────────
// Un avoir corrige une facture VALIDÉE sans jamais la rouvrir (CLAUDE.md). Il s'enregistre d'un seul tenant par
// `enregistrer_facture` (migration mentions_de_la_facture) : son numéro de la série « A », l'avoir validé et ses lignes
// dans une transaction. L'écran le faisait en trois allers-retours — un numéro consommé, l'avoir inséré validé, puis ses
// lignes —, et un échec au milieu laissait un numéro perdu ou un avoir sans lignes. La base reprend de la facture
// d'origine ses parties et ce qu'elle dit de l'opération : l'appelant ne donne que la date, le motif, les mentions et
// les lignes qu'il crédite.

const centimes = (euros: number) => Math.round(euros * 100)
// Le négatif d'un montant, sans « −0 » : un zéro reste un zéro, à l'écran comme dans une comparaison.
const oppose = (euros: number) => (euros === 0 ? 0 : -euros)

// `dejaCredite` vit dans montantsFacture.ts, pur, que « Mon analyse » (lib/analyseClient.ts) lit sans le client Supabase.

// Ce que la base refuserait, dit avant le clic et dans son ordre (`enregistrer_facture`). `lignes` sont celles qu'on
// CRÉDITE, quantités positives : l'écran les saisit ainsi, `creerAvoir` les rend négatives. `credite` vaut null quand on
// ne sait pas ce que les autres avoirs de la facture ont crédité — la liste des factures lue en partie : la base en juge
// alors seule, plutôt qu'un plafond calculé sur une liste incomplète.
//
// L'AVOIR D'UNE FACTURE REPRISE (étape A8c6 ; lib/avoirDUneFactureReprise.ts) : la base l'accepte depuis A8b, et juge en plus,
// au rang qui suit la date de la facture, la reprise mixte et la date de reprise ; son plafond déduit aussi ses avoirs repris.
// `reprise` : ce que la fenêtre a lu pour CETTE facture, null pour toute autre (et tant qu'elle n'est pas revenue : l'avoir
// d'une reprise est alors retenu). Sans valeur par défaut : un appelant qui l'oublierait ne compile pas.
// Le début du refus du plafond de `refusAvoir`, que `arrondiDesRemisesAuPlafond` reconnaît.
const DEBUT_DU_REFUS_DU_PLAFOND = 'Cet avoir créditerait '

/**
 * avoir#2 (relecture du 26/12/2026) : des avoirs partiels successifs d'une ligne remisée reprennent chacun la remise au
 * prorata, arrondie au centime (RL-Q4 (A)) ; le dernier peut alors créditer un centime de trop par ligne, et le refus du
 * plafond ne disait pas pourquoi. Quand `refus` est ce refus-là, que l'écart tient dans un centime par ligne dont la remise
 * proposée n'a pas été retouchée (`numerosProposes`, les numéros AFFICHÉS), la phrase qui le dit ; nulle sinon. Ce que
 * les avoirs précédents ont repris de remise n'est pas lu : la remise qui solde ne se propose pas d'emblée.
 */
export function arrondiDesRemisesAuPlafond(
  refus: string | null,
  origine: Pick<FactureEmise, 'montant_ttc'>,
  lignes: LigneAEnregistrer[],
  credite: number | null,
  numerosProposes: readonly number[],
): string | null {
  if (refus === null || !refus.startsWith(DEBUT_DU_REFUS_DU_PLAFOND) || numerosProposes.length === 0 || credite === null) return null
  const ecart = centimes(totauxRemises(lignes, false).montant_ttc) - (centimes(origine.montant_ttc) - centimes(credite))
  if (!(ecart > 0 && ecart <= numerosProposes.length)) return null
  return `La remise reprise proposée au prorata (${forme(numerosProposes.length, 'ligne')} ${numerosProposes.join(', ')}) est arrondie `
    + `au centime : après des avoirs partiels, cet arrondi laisse ${accorder(ecart, 'centime')} de trop. La remise se retouche, `
    + 'de cet écart au plus, pour solder la facture.'
}

export function refusAvoir(
  origine: Pick<FactureEmise, 'id' | 'type' | 'statut' | 'numero' | 'date_emission' | 'montant_ttc' | 'nature_operation'>,
  dateEmission: string,
  lignes: LigneAEnregistrer[],
  credite: number | null,
  reprise: LectureDeLaRepriseDeLOrigine | null,
): string | null {
  if (lignes.length === 0) return 'Au moins une ligne avec une quantité doit rester à créditer.'
  if (origine.type !== 'facture' || !estUneVente(origine)) {
    return 'Un avoir corrige une facture validée, jamais un brouillon ni un autre avoir.'
  }
  if (!dateEmission) return "La date d'émission de l'avoir est à renseigner."
  if (dateEmission < origine.date_emission) {
    return `Un avoir ne précède pas la facture qu'il corrige (émise le ${formatDate(origine.date_emission)}).`
  }
  const refusDeLaFactureReprise = refusDeLaReprise(origine, dateEmission, reprise)
  if (refusDeLaFactureReprise !== null) return refusDeLaFactureReprise
  if (lignes.some((l) => !(l.quantite > 0))) return 'Chaque ligne créditée porte une quantité positive.'
  // Net des remises reprises (RL-Q4) ; sans remise, `calculerTotaux` au centime près. Les lignes créditées, quantités positives :
  // leur brut est celui du document de l'avoir, relu en positif.
  const montant = centimes(totauxRemises(lignes, false).montant_ttc)
  if (montant <= 0) return 'Un avoir crédite un montant : son total TTC doit être positif.'
  const dejaCrediteEnTout = crediteDeLOrigine(origine, credite, reprise)
  if (dejaCrediteEnTout !== null) {
    const reste = centimes(origine.montant_ttc) - centimes(dejaCrediteEnTout)
    if (montant > reste) {
      // La facture créditée, nommée comme la base la nomme (PATIENTSQL-Q7, la préparée n° 218) : son numéro le drapeau baissé.
      const facture = laFactureDuPlafondDUnAvoir(origine, REFUS_SANS_NUMERO_AU_PLAFOND_D_UN_AVOIR_EN_BASE)
      return `${DEBUT_DU_REFUS_DU_PLAFOND}${formatMoney(montant / 100)} : la facture ${facture} n'a plus que ` +
        `${formatMoney(Math.max(reste, 0) / 100)} à créditer.`
    }
  }
  return null
}

// Une ligne d'avoir : les quatre champs d'hier, et — étape A7b, quand l'écran les donne — l'unité, la référence et la nature
// de la ligne qu'elle crédite, que l'avoir imprime comme elle.
export type LigneDAvoir = LigneAEnregistrer & {
  unite?: UniteArticle | null; reference?: string | null; nature?: NatureArticle | null
  // La reprise d'un acompte que la ligne défait, sur l'avoir d'une facture finale (étape P5b5b) ; absente ailleurs.
  reprise_facture_id?: string | null
}

/** L'avoir TEL QU'IL PART à `enregistrer_facture` : l'en-tête (le total des lignes, négatif) et les lignes, quantités négatives. */
export function avoirQuiPart(
  origineId: string,
  avoir: { dateEmission: string; motif: string; mentionsLegales: string; lignes: LigneDAvoir[] },
): { entete: Record<string, unknown>; lignes: Record<string, unknown>[] } {
  // Le total des lignes nettes de leur remise (RL3) : sans remise, `calculerTotaux` au centime près.
  const totaux = totauxRemises(avoir.lignes, false)
  return {
    entete: {
      type: 'avoir',
      facture_origine_id: origineId,
      date_emission: avoir.dateEmission,
      notes: avoir.motif.trim() || null,
      mentions_legales: avoir.mentionsLegales.trim() || null,
      montant_ht: oppose(totaux.montant_ht),
      montant_tva: oppose(totaux.montant_tva),
      montant_ttc: oppose(totaux.montant_ttc),
    },
    lignes: avoir.lignes.map((l) => ({
      designation: l.designation, quantite: oppose(l.quantite), prix_unitaire_ht: l.prix_unitaire_ht, taux_tva: l.taux_tva,
      // Une clé que l'écran ne donne pas ne part pas : drapeau baissé, la ligne est celle d'hier, au caractère près.
      ...(l.unite !== undefined ? { unite: l.unite } : {}),
      ...(l.reference !== undefined ? { reference: l.reference } : {}),
      ...(l.nature !== undefined ? { nature: l.nature } : {}),
      ...(l.reprise_facture_id != null ? { reprise_facture_id: l.reprise_facture_id } : {}),
      // La remise reprise (RL-Q4 (A)) : aucune clé sans remise ni motif.
      ...clesDeLaRemise({ remise_centimes: l.remise_centimes ?? null, remise_motif: l.remise_motif ?? null }),
    })),
  }
}

// L'avoir, enregistré et validé d'un seul tenant. Ses montants et ses lignes sont stockés NÉGATIFS (voir
// FactureEmise.type) : sommer les montants d'un dossier annule l'avoir sans cas particulier. L'en-tête est le total
// des lignes envoyées, comme pour une facture.
export async function creerAvoir(
  dossierId: string,
  origineId: string,
  avoir: { dateEmission: string; motif: string; mentionsLegales: string; lignes: LigneDAvoir[] },
): Promise<{ id: string; numero: string | null }> {
  const { entete, lignes } = avoirQuiPart(origineId, avoir)
  return enregistrerFacture(dossierId, null, entete, lignes as unknown as LigneAEnregistrer[], true)
}

// ── LA SUPPRESSION D'UN BROUILLON (espace client, étape P2) ─────────────────────────────────────────────────────────
// `supprimer_brouillon_facture(dossier, facture)` (migration ventes_du_client_facturation) supprime un brouillon et ses
// lignes, pour le cabinet comme pour le client qui porte le droit « Ventes » : un seul chemin. Elle refuse dans cet ordre
// — l'accès au dossier ANNONCÉ, avant toute lecture (42501), la facture introuvable dans ce dossier (P0002), une facture
// validée (22023, les mots de la garde) — et rend l'identifiant supprimé : l'écran ne dit « supprimé » que sur ce que la
// base a rendu.
//
// EST-ELLE EN BASE ? Oui : sa migration, qui se colle (son texte supprime), l'a été par le cabinet le 10/10/2026
// (20261010130643), et l'export la porte depuis. L'onglet Factures supprime donc un brouillon par elle, et plus
// directement : la policy du cabinet qui le permettait reste en place, mais aucun écran ne la prend plus. factures.test.ts
// vire au rouge si l'export cesse de porter la fonction tant que ceci reste `true`.
export const SUPPRESSION_BROUILLON_EXPORTEE: boolean = true

/** Supprime un brouillon par la base. Rend l'identifiant qu'elle a supprimé ; lève son refus, sous ses mots. */
export async function supprimerBrouillon(dossierId: string, factureId: string): Promise<string> {
  const { data, error } = await supabase.rpc('supprimer_brouillon_facture', { p_dossier_id: dossierId, p_facture_id: factureId })
  if (error) throw new Error(error.message)
  if (data !== factureId) throw new Error("La suppression du brouillon n'a pas rendu la facture supprimée.")
  return data
}

// Représentation triée par ordre d'affichage — les lignes arrivent de Supabase déjà triées par la
// requête (order('ordre')), mais toute fonction qui les reçoit d'ailleurs (ex. un futur export) ne
// doit pas supposer cet ordre déjà garanti.
export function trierLignes<T extends Pick<FactureLigne, 'ordre'>>(lignes: T[]): T[] {
  return [...lignes].sort((a, b) => a.ordre - b.ordre)
}
