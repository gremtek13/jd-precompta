import { estUneFactureReprise } from './facturesReprises'
import { calculerLigne } from './montantsFacture'
import { formatDate } from './format'
import { motifExoneration, refusTauxPositif } from './statutTva'
import { nomDeLEmetteur } from './nomDeLEmetteur'
import { centimesDeLaLigneRemisee } from './remiseParLigne'
import type { ArticleExoneration, FactureEmise, NatureOperation, StatutTva } from './types'

// LA FACTURE ÉLECTRONIQUE ÉMISE (ligne 28.5 de la feuille de route, étape c) : une facture validée de l'application,
// écrite dans la syntaxe CII de la norme EN 16931, pour qu'une plateforme agréée la transmette à son destinataire — une
// entreprise, ou un organisme public par Chorus Pro. Le module est pur : il ne lit rien en base et n'appelle personne ;
// la fonction de dépôt (étape c3) lui donne la facture, ses lignes et l'identité du dossier.
//
// SES SOURCES SONT PUBLIQUES, ET C'EST UNE RÈGLE DU PROJET : la norme AFNOR XP Z12-012 interdit qu'on l'exploite par une
// IA, donc rien ici n'en vient. L'ordre des éléments est celui du schéma CII D16B que publient les artefacts de
// validation de la norme EN 16931 (Commission européenne, CEN/TC 434) ; les règles BR- sont celles de leur Schematron ;
// les règles G1. et G2. sont celles des spécifications externes de la DGFiP (annexe 7, v1.9) ; le code service et le
// numéro d'engagement d'un organisme public suivent l'annexe EDI de Chorus Pro (AIFE). Chaque fichier que ce module
// produit pour ses tests est passé au validateur officiel de la norme (outils/facturation/valider.mjs) avant d'y être
// figé.
//
// UN AVOIR DE LA NORME PORTE DES MONTANTS POSITIFS : son type (381) dit que c'est un avoir. L'application le stocke
// négatif, quantités comprises (voir FactureEmise.type) : le document se lit donc dans le sens de son type, et chaque
// ligne se recalcule sur la quantité de ce sens. C'est exactement le calcul qui a fait l'en-tête de l'avoir (`creerAvoir`
// totalise les lignes créditées, positives, puis rend l'en-tête négatif) : les montants transmis sont ceux qu'on a
// validés, au centime, et le module le vérifie plutôt que de le supposer.
//
// RIEN N'EST DEVINÉ. Ce qui manque à la facture pour être transmise est dit, tout ensemble et avant le clic
// (`refusEmission`) ; le module ne comble rien — ni un SIREN absent, ni une catégorie de TVA, ni une adresse.

// ── DÉBUT COPIE factureCii ───────────────────────────────────────────────────────────────────────────────────────────
// Ce bloc est recopié AU CARACTÈRE PRÈS dans les Edge Functions qui transmettent une facture (superpdp-emit,
// plateforme-agreee), après ceux de montantsFacture.ts, de remiseParLigne.ts et de statutTva.ts : elles sont auto-portées, et ce qu'elles
// transmettent doit être le fichier que les tests de ce module ont passé au validateur officiel. Il ne nomme rien
// d'autre hors de lui que trois types, que chaque fonction déclare comme types.ts les déclare (StatutTva,
// ArticleExoneration, NatureOperation). `copiesFacturation.test.ts` compare chaque copie à celui-ci et l'exécute.

export const PROFIL_EN16931 = 'urn:cen.eu:en16931:2017'

// L'unité « pièce » de la recommandation 20 de la CEE-ONU : l'application ne distingue pas encore les unités par ligne
// (une heure, un kilogramme), et la règle BR-23 en exige une sur chaque ligne.
export const UNITE_GENERIQUE = 'C62'

// Les taux que la DGFiP admet (règle G1.24), en pour cent.
export const TAUX_ADMIS: readonly number[] = [0, 0.9, 1.05, 1.75, 2.1, 5.5, 7, 8.5, 9.2, 9.6, 10, 13, 19.6, 20, 20.6]

// L'adresse électronique d'une partie dans l'annuaire de la facturation électronique : le schéma « FRCTC electronic
// address » (0225 de la liste ISO 6523, que l'annexe 7 de la DGFiP ajoute), dont la valeur est le SIREN, puis au besoin
// le SIRET, un code de routage ou un suffixe, séparés par « _ » (règles G1.93, G1.95 et G1.115).
export const SCHEMA_ADRESSE_ELECTRONIQUE = '0225'
const SCHEMA_SIREN = '0002'
const SCHEMA_SIRET = '0009'

const NS = {
  rsm: 'urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100',
  qdt: 'urn:un:unece:uncefact:data:standard:QualifiedDataType:100',
  ram: 'urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100',
  udt: 'urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100',
} as const

export interface VendeurCii {
  // L'identité de l'émetteur, telle que la facture l'a figée à sa validation (emetteur_nom, emetteur_siret,
  // emetteur_adresse) — jamais celle d'aujourd'hui.
  nom: string | null
  siret: string | null
  adresse: string | null
  // Le numéro de TVA intracommunautaire du dossier (BT-31). Celui d'un dossier redevable se calcule sur son SIREN
  // (`numeroTvaFrancais`) ; un dossier en franchise ou exonéré n'en a pas toujours un : il se calcule de même quand le
  // cabinet a dit qu'il en a un (`numero_tva_attribue`), et le module ne l'invente jamais.
  numeroTva: string | null
  // Le cabinet a dit que ce dossier en franchise ou exonéré a un numéro de TVA (la case de l'onglet TVA) : s'il manque
  // encore, c'est qu'il ne se calcule pas, et ce n'est plus la case qui se réclame.
  numeroTvaAttribue: boolean
  statutTva: StatutTva | null
  articleExoneration: ArticleExoneration | null
}

export interface OrigineCii {
  numero: string | null
  date_emission: string
}

// Une ligne de la facture (`facture_lignes`), telle que le générateur la lit.
export interface LigneCii {
  ordre: number
  designation: string
  quantite: number
  prix_unitaire_ht: number
  taux_tva: number
  // Sa provenance, figée avec la facture (étape A7a) : l'unité (BT-130, un code de la recommandation 20 de la CEE-ONU, la
  // liste fermée des articles) et la référence de l'article (BT-155). Le générateur ne les lit que d'une facture qui a
  // figé ses mentions (`mentions_figees`) ; nulles, ou absentes d'une lecture d'avant, elles ne changent rien.
  unite?: string | null
  reference?: string | null
  // La remise de la ligne (MANQ2-Q3 (A), RL4 ; docs/conceptions/68-remise-par-ligne.md) : un nombre entier de centimes,
  // positif dans le sens du document, et son motif, que la base pose ensemble et fige avec la facture (préparée n° 42,
  // `remises_des_lignes`). FACULTATIVES : nulles, ou absentes d'une lecture qui ne les nomme pas, aucune remise — et la ligne
  // s'écrit à l'octet près comme hier. Posées, la ligne porte son BG-27 et son net (BT-131), calculé par
  // `centimesDeLaLigneRemisee` (bloc remiseParLigne), jamais autrement.
  remise_centimes?: number | null
  remise_motif?: string | null
}

// La facture (`factures_emises`), telle que le générateur la lit : les colonnes dont il se sert, sous leurs types en
// base. FactureEmise (types.ts) en porte d'autres, et le compilateur vérifie qu'elle se lit comme celle-ci
// (copiesFacturation.test.ts) : une valeur ajoutée à l'une de ses listes fermées ne passerait pas ici en silence.
export interface FactureCii {
  numero: string | null
  statut: 'brouillon' | 'validee'
  type: 'facture' | 'avoir'
  date_emission: string
  date_echeance: string | null
  tiers_nom: string
  tiers_adresse: string | null
  tiers_siret: string | null
  montant_ht: number
  montant_tva: number
  montant_ttc: number
  mentions_legales: string | null
  type_client: 'assujetti' | 'organisme_public' | 'non_assujetti' | 'etranger' | null
  tiers_siren: string | null
  tiers_adresse_electronique: string | null
  code_service: string | null
  numero_engagement: string | null
  nature_operation: NatureOperation | null
  date_prestation: string | null
  periode_debut: string | null
  periode_fin: string | null
  livraison_adresse: string | null
  livraison_code_postal: string | null
  livraison_ville: string | null
  livraison_pays: string | null
  option_debits: boolean | null
  // CE QUE LA FACTURE A FIGÉ À SA VALIDATION (étape A7a, en base depuis le 29/10/2026 ; le CII les lit depuis A7c) : vrai
  // seulement sur une facture validée depuis, qui porte alors son statut et son numéro de TVA, ses conditions de paiement
  // et le RIB confirmé du jour. Une facture d'avant a `mentions_figees` faux et le reste nul, et s'écrit comme hier, à
  // l'octet près. FACULTATIVES, comme dans FactureEmise : une lecture qui ne les porte pas n'a rien figé.
  mentions_figees?: boolean
  statut_tva?: StatutTva | null
  article_exoneration?: ArticleExoneration | null
  numero_tva_attribue?: boolean | null
  numero_tva_imprime?: string | null
  // Un des moyens de `parametres_facturation_moyen_prefere_check` (MOYENS_DE_PAIEMENT_CII).
  moyen_prefere?: string | null
  escompte?: string | null
  penalites?: string | null
  iban_imprime?: string | null
  bic_imprime?: string | null
  titulaire_imprime?: string | null
  // La dénomination que la facture a figée (A7a), que le papier imprime pour l'émetteur : le nom du vendeur (BT-27) d'une
  // facture figée depuis FACT-Q5, par la règle de l'aperçu et de l'e-mail (`nomDeLEmetteur`, bloc copié à côté de celui-ci).
  denomination_imprimee?: string | null
  // LA CASE « DÉJÀ PAYÉE » (MANQ2-Q1 (A) ; migration n° 44 `facture_deja_payee`, préparée, pas appliquée) : vraie, la facture
  // est payée à son émission, et elle part sous le cadre B2, S2 ou M2 (`CADRES_DEJA_PAYEE`). FACULTATIVE : une lecture qui ne
  // la porte pas — les fonctions ne la nomment que sous `FACTURE_DEJA_PAYEE_EN_BASE` — n'a rien dit, et la facture part sous
  // le cadre d'hier, à l'octet près.
  deja_payee?: boolean | null
}

// ── Ce que la facture a figé : ses conditions de paiement (étape A7c) ───────────────────────────────────────────────
// L'aperçu imprimé (lib/mentionsFigeesVue.ts, `ceQueLaFactureImprime`) et le CII les composent par cette seule fonction :
// le texte que l'acheteur lit sur le papier est celui qu'il reçoit dans le fichier.

// L'indemnité forfaitaire pour frais de recouvrement : un montant que la loi fixe (C. com., art. D441-5), qu'aucun paramètre
// ne porte ; elle se dit, comme l'escompte et les pénalités, d'une facture à un professionnel (C. com., art. L441-9, I).
export const INDEMNITE_DE_RECOUVREMENT = 'Indemnité forfaitaire pour frais de recouvrement en cas de retard de paiement : 40 € '
  + '(C. com., art. D441-5).'

// Les moyens de paiement d'un dossier (`parametres_facturation_moyen_prefere_check`), sous le libellé de l'écran
// (MOYENS_ENCAISSEMENT d'encaissementsFactures.ts, que factureCii.test.ts confronte à celui-ci) et le code UNTDID 4461 que
// le CII en transmet (BT-81 ; règle BR-CL-16 des artefacts EN 16931 v1.3.16, qui en tient la liste). Le virement est
// SEPA (58 : un IBAN figé est celui d'un compte de la zone) ; l'effet de commerce, la lettre de change que le créancier
// tire sur son débiteur (70) ; la compensation, celle entre partenaires (97) ; « autre » n'en désigne aucun (1).
export const MOYENS_DE_PAIEMENT_CII: Readonly<Record<string, { libelle: string; code: string }>> = Object.freeze({
  virement: { libelle: 'Virement', code: '58' },
  cheque: { libelle: 'Chèque', code: '20' },
  carte: { libelle: 'Carte bancaire', code: '48' },
  prelevement: { libelle: 'Prélèvement', code: '59' },
  especes: { libelle: 'Espèces', code: '10' },
  effet: { libelle: 'Effet de commerce', code: '70' },
  compensation: { libelle: 'Compensation', code: '97' },
  autre: { libelle: 'Autre', code: '1' },
})

// Le code « instrument non défini » (UNTDID 4461) : un RIB figé sans moyen préféré ne dit pas comment payer.
const MOYEN_NON_DEFINI = '1'

export interface ConditionsFigees {
  // Chacune est le texte imprimé, ou nulle quand la facture ne le porte pas.
  moyen: string | null
  escompte: string | null
  penalites: string | null
  indemnite: string | null
}

/**
 * Les conditions de paiement qu'une facture qui a figé ses mentions imprime, de ses seules colonnes : le moyen préféré,
 * puis, à un professionnel (une entreprise assujettie ou un organisme public), l'escompte, les pénalités et l'indemnité
 * forfaitaire. Un texte vide n'est pas imprimé.
 */
export function conditionsFigees(
  f: Pick<FactureCii, 'type_client' | 'moyen_prefere' | 'escompte' | 'penalites'>,
): ConditionsFigees {
  const professionnel = f.type_client === 'assujetti' || f.type_client === 'organisme_public'
  const texte = (t: string | null | undefined) => (t == null || t === '' ? null : t)
  const moyen = f.moyen_prefere ? MOYENS_DE_PAIEMENT_CII[f.moyen_prefere]?.libelle ?? f.moyen_prefere : null
  return {
    moyen: moyen ? `Moyen de paiement préféré : ${moyen.toLowerCase()}.` : null,
    escompte: professionnel ? texte(f.escompte) : null,
    penalites: professionnel ? texte(f.penalites) : null,
    indemnite: professionnel ? INDEMNITE_DE_RECOUVREMENT : null,
  }
}

// ── L'acompte d'un devis (étape P5b4a ; conception : HISTORIQUE.md, « L'ACOMPTE D'UN DEVIS : LA CONCEPTION (P5B) ») ──
// La migration `acomptes_des_devis` marque la facture d'acompte (`factures_emises.acompte`, figée, jamais un avoir ; la
// date de son versement, `date_versement_acompte`, nulle le jour de la facture) et chaque ligne de la facture FINALE qui
// en reprend une, au signe opposé (`facture_lignes.reprise_facture_id`). Sources : annexe 7 v1.9 des spécifications
// externes de la DGFiP, G1.01 (386, la facture d'acompte ; 503, son avoir), G1.02 (B4, S4, M4 : « facture définitive
// après acompte »), G1.60 (ni 386 ni 503 sous ces cadres) ; annexe 1 v1.2, BT-9 (« date de versement en cas
// d'acompte ») et BG-3 (la facture finale faisant référence aux factures de pré-paiement).
//
// UN SEUL BG-3 PASSE LE SCHÉMA : le schéma CII D16B de la norme (artefacts de validation 1.3.16, HeaderTradeSettlementType)
// n'admet qu'un `InvoiceReferencedDocument` d'en-tête, quand le modèle sémantique en admet plusieurs et le format F1 D22B
// de la DGFiP aussi. La finale cite donc en BG-3 le plus ancien des acomptes qu'elle reprend, et TOUS dans ses conditions
// de paiement (BT-20) comme dans ses lignes (« Reprise de l'acompte F… du … ») : la référence aux différentes factures
// d'acompte (BOI-TVA-DECLA-30-20-20-10, § 60) est dans le document.

/** Une facture d'acompte qu'une ligne de la finale reprend, telle que la base la rend : `acompte` nul s'il n'est pas lu. */
export interface FactureDAcompteCii {
  id: string
  numero: string | null
  date_emission: string
  acompte: boolean | null
}

/** Une ligne de la finale qui reprend un acompte : son rang en base, et la facture reprise (nulle : illisible). */
export interface RepriseCii {
  ordre: number
  factureId: string | null
}

/**
 * La marque d'acompte et les reprises d'une facture. Un paramètre OBLIGATOIRE du générateur : une fonction qui ne lit pas
 * ces colonnes (la base de production ne les a pas encore) passe `SANS_ACOMPTE_CII`, et la facture s'écrit comme hier.
 */
export interface AcompteCii {
  // La facture est-elle une facture d'acompte ? Nul : la marque n'est pas lue.
  acompte: boolean | null
  // La date du versement de l'acompte (BT-9), quand elle diffère de celle de la facture.
  dateVersement: string | null
  // L'avoir : la facture qu'il corrige est-elle une facture d'acompte ? Nul : pas lu ; faux hors d'un avoir.
  origineAcompte: boolean | null
  reprises: readonly RepriseCii[]
  // Les factures d'acompte que les reprises citent, lues une par une.
  acomptesRepris: readonly FactureDAcompteCii[]
}

/** Ni acompte ni reprise : ce que passe une fonction qui ne lit pas les colonnes de l'acompte. */
export const SANS_ACOMPTE_CII: AcompteCii = Object.freeze({
  acompte: false,
  dateVersement: null,
  origineAcompte: false,
  reprises: Object.freeze([]),
  acomptesRepris: Object.freeze([]),
})

/**
 * L'acompte d'une facture, tel que les lignes lues le portent. Une valeur qui n'a pas la forme de sa colonne (absente
 * de la lecture, ou d'un autre type) est ILLISIBLE, jamais un « non » : le générateur refuse alors de transmettre.
 */
export function acompteLu(
  facture: { acompte?: unknown; date_versement_acompte?: unknown },
  lignes: readonly { ordre: number; reprise_facture_id?: unknown }[],
  origine: { acompte?: unknown } | null,
  repris: readonly { id: string; numero: string | null; date_emission: string; acompte?: unknown }[],
): AcompteCii {
  const versement = facture.date_versement_acompte
  const versementLu = versement === null || typeof versement === 'string'
  return {
    acompte: typeof facture.acompte === 'boolean' && versementLu ? facture.acompte : null,
    dateVersement: typeof versement === 'string' ? versement : null,
    origineAcompte: origine === null ? false : typeof origine.acompte === 'boolean' ? origine.acompte : null,
    reprises: lignes
      .filter((l) => l.reprise_facture_id !== null)
      .map((l) => ({ ordre: l.ordre, factureId: typeof l.reprise_facture_id === 'string' ? l.reprise_facture_id : null })),
    acomptesRepris: repris.map((r) => ({
      id: r.id, numero: r.numero, date_emission: r.date_emission, acompte: typeof r.acompte === 'boolean' ? r.acompte : null,
    })),
  }
}

export interface DonneesCii {
  facture: FactureCii
  lignes: LigneCii[]
  vendeur: VendeurCii
  // La facture qu'un avoir corrige (règles BR-55 et G1.31 : son numéro, et sa date).
  origine: OrigineCii | null
  acompte: AcompteCii
  // AAAA-MM-JJ : une facture ne se date pas dans l'avenir (règle G1.07).
  aujourdHui: string
}

// ── Identifiants ───────────────────────────────────────────────────────────────────────────────────────────────────

// La clé de Luhn : le dernier chiffre d'un SIREN ou d'un SIRET contrôle les autres (INSEE). Elle attrape la faute de
// frappe que l'annuaire refuserait — après la transmission, et sans dire laquelle.
function luhn(chiffres: string): boolean {
  let somme = 0
  for (let i = 0; i < chiffres.length; i++) {
    let d = Number(chiffres[chiffres.length - 1 - i])
    if (i % 2 === 1) {
      d *= 2
      if (d > 9) d -= 9
    }
    somme += d
  }
  return somme % 10 === 0
}

export function sirenValide(siren: string | null | undefined): siren is string {
  return siren != null && /^\d{9}$/.test(siren) && luhn(siren)
}

// Les établissements de La Poste (SIREN 356000000), trop nombreux pour la clé de Luhn, ont un SIRET dont la somme des
// chiffres est un multiple de 5 (INSEE) ; son siège (35600000000048) garde la clé de Luhn.
const SIEGE_DE_LA_POSTE = '35600000000048'

export function siretValide(siret: string | null | undefined): siret is string {
  if (siret == null || !/^\d{14}$/.test(siret)) return false
  if (siret.startsWith('356000000') && siret !== SIEGE_DE_LA_POSTE) {
    return [...siret].reduce((s, c) => s + Number(c), 0) % 5 === 0
  }
  return luhn(siret)
}

export function sirenDe(siret: string | null | undefined): string | null {
  const chiffres = (siret ?? '').replace(/\s/g, '')
  return /^\d{9}(\d{5})?$/.test(chiffres) ? chiffres.slice(0, 9) : null
}

// Le numéro de TVA intracommunautaire français d'une entreprise : FR, une clé de deux chiffres, le SIREN (CGI, art. 286
// ter ; clé = (12 + 3 × (SIREN modulo 97)) modulo 97).
export function numeroTvaFrancais(siren: string): string {
  const cle = (12 + 3 * (Number(siren) % 97)) % 97
  return `FR${String(cle).padStart(2, '0')}${siren}`
}

// ── Adresse ────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface AdresseStructuree {
  lignes: string[]
  codePostal: string | null
  ville: string | null
}

// Une adresse saisie en texte libre, rangée dans les champs de la norme (BT-35 à BT-38) : la ligne qui commence par un
// code postal français de cinq chiffres donne le code postal et la ville, les autres sont les lignes de l'adresse.
// Une adresse sur une seule ligne qui finit par « , 75001 Paris » se lit de même. Rien d'autre n'est interprété : sans
// code postal reconnu, tout reste dans les lignes, telles qu'écrites.
export function adresseStructuree(texte: string | null): AdresseStructuree {
  let lignes = (texte ?? '').split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter((l) => l !== '')
  if (lignes.length === 1) {
    const m = /^(.+?),\s*(\d{5}\s+\S.*)$/.exec(lignes[0])
    if (m) lignes = [m[1].trim(), m[2].trim()]
  }
  for (let i = lignes.length - 1; i >= 0; i--) {
    const m = /^(\d{5})\s+(\S.*)$/.exec(lignes[i])
    if (m) return { lignes: lignes.filter((_, j) => j !== i), codePostal: m[1], ville: m[2] }
  }
  return { lignes, codePostal: null, ville: null }
}

// ── Lignes et montants ─────────────────────────────────────────────────────────────────────────────────────────────

export type CategorieTva = 'S' | 'E'

export interface LigneDocument {
  numero: number
  libelle: string
  // Dans le sens du document : positives sur une facture comme sur un avoir, sauf une remise, négative.
  quantite: number
  prix: number
  taux: number
  categorie: CategorieTva
  // Le montant NET de la ligne (BT-131), et sa TVA : nets de la remise de la ligne quand elle en porte une.
  htCentimes: number
  tvaCentimes: number
  // La remise de la ligne (BG-27 : BT-136 son montant, positif ; BT-139 son motif), ou nulle.
  remise: { centimes: number; motif: string } | null
}

export interface GroupeTva {
  categorie: CategorieTva
  taux: number
  baseCentimes: number
  tvaCentimes: number
  codeMotif: string | null
  motif: string | null
}

export interface MontantsDocument {
  lignes: LigneDocument[]
  groupes: GroupeTva[]
  htCentimes: number
  tvaCentimes: number
  ttcCentimes: number
}

const centimes = (euros: number) => Math.round(euros * 100)

// La ligne dans le sens du document. Le prix d'une ligne de la norme n'est jamais négatif (règle BR-27, G1.16) : une
// remise saisie avec un prix négatif se transmet avec une quantité négative, au même produit — donc au même montant,
// au bit près, puisque le produit de deux flottants ne dépend pas de leurs signes.
//
// UNE LIGNE QUI PORTE SA REMISE (RL4) : sa quantité et son prix restent ceux du brut (BT-129, BT-146), sa remise part en
// BG-27, et son montant (BT-131) est le NET — « quantité × prix net, moins les remises de ligne » (EN 16931-1, BT-131) —, sa
// TVA calculée sur ce net (CGI, art. 267, II). Les deux viennent de `centimesDeLaLigneRemisee` sur les valeurs ENREGISTRÉES
// de la ligne, le calcul de `centimes_ligne_remisee` qui a fait l'en-tête : la base de chaque taux est la somme des nets
// (BR-S-08, BR-E-08), le total des lignes aussi (BR-CO-10). Une ligne sans remise se calcule comme hier, par le même chemin.
export function montantsDuDocument(facture: Pick<FactureCii, 'type'>, lignes: LigneCii[], motif: { code: string; texte: string } | null): MontantsDocument {
  const sens = facture.type === 'avoir' ? -1 : 1
  const triees = [...lignes].sort((a, b) => a.ordre - b.ordre)
  const doc: LigneDocument[] = triees.map((l, i) => {
    let quantite = l.quantite * sens
    let prix = l.prix_unitaire_ht
    if (prix < 0) {
      quantite = -quantite
      prix = -prix
    }
    const remise = l.remise_centimes ?? null
    let htCentimes: number
    let tvaCentimes: number
    if (remise === null) {
      const c = calculerLigne(quantite, prix, l.taux_tva)
      htCentimes = centimes(c.montant_ht)
      tvaCentimes = centimes(c.montant_tva)
    } else {
      const c = centimesDeLaLigneRemisee(l.quantite, l.prix_unitaire_ht, l.taux_tva, facture.type === 'avoir', remise)
      htCentimes = c.ht
      tvaCentimes = c.tva
    }
    return {
      numero: i + 1,
      libelle: l.designation,
      quantite: quantite === 0 ? 0 : quantite,
      prix,
      taux: l.taux_tva,
      categorie: l.taux_tva > 0 ? 'S' : 'E',
      htCentimes,
      tvaCentimes,
      remise: remise === null ? null : { centimes: remise, motif: l.remise_motif ?? '' },
    }
  })
  const groupes: GroupeTva[] = []
  for (const l of doc) {
    let g = groupes.find((x) => x.categorie === l.categorie && x.taux === l.taux)
    if (!g) {
      g = {
        categorie: l.categorie,
        taux: l.taux,
        baseCentimes: 0,
        tvaCentimes: 0,
        codeMotif: l.categorie === 'E' ? motif?.code ?? null : null,
        motif: l.categorie === 'E' ? motif?.texte ?? null : null,
      }
      groupes.push(g)
    }
    g.baseCentimes += l.htCentimes
    g.tvaCentimes += l.tvaCentimes
  }
  // Dans un ordre qui ne dépend pas de la saisie : les taux du plus fort au plus faible.
  groupes.sort((a, b) => b.taux - a.taux)
  const htCentimes = doc.reduce((s, l) => s + l.htCentimes, 0)
  const tvaCentimes = doc.reduce((s, l) => s + l.tvaCentimes, 0)
  return { lignes: doc, groupes, htCentimes, tvaCentimes, ttcCentimes: htCentimes + tvaCentimes }
}

// ── Ce qui empêche de transmettre ──────────────────────────────────────────────────────────────────────────────────

// Un nombre décimal écrit sans exposant, avec au plus `decimales` chiffres après le point ; null s'il en porte plus, ou
// s'il ne s'écrit pas exactement — infini, ou au-delà de 2^53 unités de sa dernière décimale, où un nombre à virgule
// flottante ne dit plus ses derniers chiffres : `Number.isSafeInteger` écarte les deux. Les quantités admettent quatre
// décimales (G1.15), les prix six (G1.16). L'écart toléré suit la grandeur de `x * f` (quelques unités de la dernière
// position du flottant, 2^-50 de sa valeur) : fixe à 1e-6, il refusait un prix à deux décimales dès 16 384 €, où l'erreur
// du flottant sur `x * 10^6` le dépasse (edge-plateforme-agreee-2001#1, relecture adverse du 01/01/2027) ; une décimale de
// trop reste refusée, son écart valant au moins 0,1 sur `x * f`.
export function decimal(x: number, decimales: number): string | null {
  const f = 10 ** decimales
  const entier = Math.round(x * f)
  if (!Number.isSafeInteger(entier) || Math.abs(x * f - entier) > Math.max(1e-6, Math.abs(x * f) * 2 ** -50)) return null
  const a = Math.abs(entier)
  const fraction = String(a % f).padStart(decimales, '0').replace(/0+$/, '')
  return `${entier < 0 ? '-' : ''}${Math.floor(a / f)}${fraction ? `.${fraction}` : ''}`
}

// Une date AAAA-MM-JJ écrite JJ/MM/AAAA, comme l'écrit formatDate (format.ts), que le bloc ne peut pas nommer ;
// une valeur d'une autre forme est rendue telle quelle.
function dateLisible(iso: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso
}

const NUMERO_ADMIS = /^[A-Za-z0-9 +_/-]{1,35}$/
const BORNES = '(années 2000 à 2099)'

// Le numéro d'une facture (G1.05) : 35 caractères au plus, chiffres, lettres, espace, « - », « + », « _ » et « / »,
// sans espace en tête, en fin ni doublé.
export function numeroAdmis(numero: string): boolean {
  return NUMERO_ADMIS.test(numero) && numero.trim() === numero && !numero.includes('  ')
}

const ADRESSE_ELECTRONIQUE = /^\d{9}(_[A-Za-z0-9._-]+(_[A-Za-z0-9_-]+)?)?$/

// Une année de 2000 à 2099, dans toute date que la facture transmet (règle G1.36).
function anneeAdmise(date: string): boolean {
  const annee = Number(date.slice(0, 4))
  return annee >= 2000 && annee <= 2099
}

// Les codes d'exonération qui sortent une facture entre entreprises de la facturation électronique (règle G2.32) :
// une facture qui ne porte QUE des opérations exonérées par les articles 261 à 261 E ne se transmet pas — sauf à un
// organisme public, que la règle excepte. La règle en énumère dix-neuf, et ce sont exactement les codes de la liste
// VATEX qui commencent ainsi (artefacts de validation 1.3.16) : le préfixe ne désigne rien d'autre.
function exonerationHorsChamp(code: string | null): boolean {
  return code != null && code.startsWith('VATEX-FR-CGI261')
}

// Tout ce qui empêche de transmettre la facture, dans l'ordre où l'écran le dit ; vide quand elle peut partir.
export function refusEmission(d: DonneesCii): string[] {
  const { facture: f, vendeur: v } = d
  const refus: string[] = []

  if (f.statut !== 'validee' || !f.numero) return ['Seule une facture validée se transmet.']
  if (!numeroAdmis(f.numero)) {
    refus.push(`Le numéro ${f.numero} ne peut pas être transmis : 35 caractères au plus — chiffres, lettres, espace, « - », « + », « _ » et « / ».`)
  }
  if (!anneeAdmise(f.date_emission)) refus.push(`La date d’émission (${dateLisible(f.date_emission)}) n’est pas une date admise ${BORNES}.`)
  else if (f.date_emission > d.aujourdHui) refus.push(`La facture est datée du ${dateLisible(f.date_emission)}, qui n’est pas encore arrivé.`)

  // Le destinataire. Un particulier et un client établi hors de France ne reçoivent pas de facture électronique :
  // l'opération se déclare par l'e-reporting.
  switch (f.type_client) {
    case null:
      refus.push('La facture doit dire à qui elle est adressée : une entreprise assujettie, ou un organisme public.')
      break
    case 'non_assujetti':
      refus.push('Une facture à un particulier ne passe pas par la plateforme : l’opération se déclare par l’e-reporting.')
      break
    case 'etranger':
      refus.push('Une facture à un client établi hors de France ne passe pas par la plateforme : l’opération se déclare par l’e-reporting.')
      break
  }
  const versEntreprise = f.type_client === 'assujetti' || f.type_client === 'organisme_public'

  if (f.nature_operation == null) {
    refus.push('La facture doit dire si elle porte sur des livraisons de biens, des prestations de services, ou les deux.')
  }

  // Le vendeur.
  const sirenVendeur = sirenDe(v.siret)
  if (videAlEcriture(v.nom)) refus.push('Le nom du dossier manque à la facture.')
  if (!sirenValide(sirenVendeur)) refus.push('Le SIRET du dossier, figé sur la facture, ne donne pas un SIREN valide (neuf chiffres et leur clé).')
  if (!v.adresse?.trim()) refus.push('L’adresse du dossier manque à la facture.')

  // Le client.
  if (versEntreprise) {
    if (videAlEcriture(f.tiers_nom)) refus.push('Le nom du client manque.')
    if (!sirenValide(f.tiers_siren)) refus.push('Le SIREN du client manque ou ne passe pas sa clé de contrôle.')
    if (!f.tiers_adresse?.trim()) refus.push('L’adresse du client manque.')
    const siret = f.tiers_siret?.replace(/\s/g, '') ?? null
    if (f.type_client === 'organisme_public' && !siret) {
      refus.push('Un organisme public se désigne par son SIRET (Chorus Pro) : celui du service destinataire est à indiquer.')
    }
    // Ce qui découle du SIREN ne se juge que sur un SIREN valide : son refus est déjà dit, et le redire sous une autre
    // forme ferait chercher deux fautes là où il n'y en a qu'une.
    if (siret) {
      if (!siretValide(siret)) refus.push('Le SIRET du client ne passe pas sa clé de contrôle.')
      else if (sirenValide(f.tiers_siren) && !siret.startsWith(f.tiers_siren)) refus.push('Le SIRET du client ne commence pas par son SIREN.')
    }
    const adresse = f.tiers_adresse_electronique
    if (adresse != null && !ADRESSE_ELECTRONIQUE.test(adresse)) {
      refus.push('L’adresse de facturation électronique du client n’a pas la forme que l’annuaire publie : SIREN, SIREN_SIRET ou SIREN_suffixe.')
    } else if (adresse != null && sirenValide(f.tiers_siren) && !adresse.startsWith(f.tiers_siren)) {
      refus.push('L’adresse de facturation électronique du client ne commence pas par son SIREN.')
    }
  }

  // La TVA, ligne par ligne.
  const motifConnu = motifExoneration(v.statutTva, v.articleExoneration)
  if (v.statutTva == null && motifConnu.refus) refus.push(motifConnu.refus)
  const triees = [...d.lignes].sort((a, b) => a.ordre - b.ordre)
  if (triees.length === 0) refus.push('La facture n’a aucune ligne.')
  const motifs = new Set<string>()
  triees.forEach((l, i) => {
    const n = i + 1
    if (videAlEcriture(l.designation)) refus.push(`Ligne ${n} : sa désignation manque.`)
    if (decimal(l.quantite, 4) == null) refus.push(`Ligne ${n} : la quantité ne s’écrit pas avec quatre décimales au plus.`)
    if (decimal(Math.abs(l.prix_unitaire_ht), 6) == null) refus.push(`Ligne ${n} : le prix ne s’écrit pas avec six décimales au plus.`)
    for (const r of refusDeLaRemise(f, l)) refus.push(`Ligne ${n} : ${r}`)
    if (!TAUX_ADMIS.includes(l.taux_tva)) {
      refus.push(`Ligne ${n} : le taux de ${String(l.taux_tva).replace('.', ',')} % n’est pas un taux de TVA admis.`)
    } else if (l.taux_tva > 0) {
      const r = refusTauxPositif(v.statutTva, l.taux_tva)
      if (r) refus.push(`Ligne ${n} : ${r}`)
    } else if (v.statutTva != null && motifConnu.refus) {
      motifs.add(motifConnu.refus)
    }
  })
  for (const m of motifs) refus.push(m)

  const motif = motifConnu.motif ? { code: motifConnu.motif.code, texte: motifConnu.motif.texte } : null
  const m = montantsDuDocument(f, triees, motif)
  const sens = f.type === 'avoir' ? -1 : 1
  if (triees.length > 0) {
    if (m.ttcCentimes <= 0) {
      refus.push(f.type === 'avoir'
        ? 'Un avoir crédite un montant : son total doit être positif.'
        : 'Le total de la facture n’est pas positif : un montant à rendre au client se fait par un avoir.')
    }
    if (centimes(sens * f.montant_ht) !== m.htCentimes || centimes(sens * f.montant_tva) !== m.tvaCentimes
      || centimes(sens * f.montant_ttc) !== m.ttcCentimes) {
      refus.push('Les montants enregistrés de la facture ne se retrouvent pas dans ses lignes : elle ne peut pas être transmise telle quelle.')
    }
  }

  // Entre entreprises, une facture qui ne porte que des opérations exonérées par l'article 261 sort du champ (G2.32) :
  // c'est alors tout ce qu'il y a à dire, et réclamer le numéro de TVA du dossier laisserait croire qu'il suffirait.
  const horsChamp = f.type_client === 'assujetti' && m.groupes.length > 0
    && m.groupes.every((g) => g.categorie === 'E' && exonerationHorsChamp(g.codeMotif))
  if (horsChamp) {
    refus.push('Une facture dont toutes les opérations sont exonérées par les articles 261 à 261 E du CGI n’entre pas dans la facturation électronique entre entreprises.')
  }

  // Une ligne à 0 % ou au taux normal demande le numéro de TVA du vendeur (règles BR-S-02, BR-E-02, G1.47). Celui d'un
  // dossier redevable découle de son SIREN, comme celui d'un dossier en franchise ou exonéré dont le cabinet a dit qu'il
  // en a un, et un statut à préciser se dit déjà : un numéro absent ne se réclame que s'il ne découle pas d'une faute
  // déjà dite.
  if (triees.length > 0 && !horsChamp) {
    if (!v.numeroTva) {
      if ((v.statutTva === 'franchise' || v.statutTva === 'exonere') && !v.numeroTvaAttribue) {
        refus.push('Le numéro de TVA intracommunautaire du dossier est nécessaire à une facture sans TVA (règle G1.47 de la DGFiP) : '
          + 's’il en a un, sa case se coche dans l’onglet TVA du dossier, sous son statut de TVA.')
      } else if (v.statutTva !== null && sirenValide(sirenVendeur)) {
        refus.push('Le numéro de TVA intracommunautaire du dossier manque.')
      }
    } else if (sirenValide(sirenVendeur) && v.numeroTva !== numeroTvaFrancais(sirenVendeur)) {
      refus.push('Le numéro de TVA intracommunautaire du dossier ne correspond pas à son SIREN.')
    }
  }

  // Ce que la facture doit dire du paiement et de l'opération.
  if (f.type === 'facture' && !f.date_echeance) {
    refus.push('La date d’échéance est à indiquer : la facture porte la date à laquelle le règlement doit intervenir (art. L441-9 du code de commerce).')
  }
  if (f.type === 'facture' && f.date_echeance && !anneeAdmise(f.date_echeance)) refus.push(`La date d’échéance n’est pas une date admise ${BORNES}.`)
  if (f.type === 'avoir') {
    if (!d.origine || !d.origine.numero) refus.push('L’avoir doit citer la facture qu’il corrige.')
    else {
      // La facture corrigée se transmet par son numéro et sa date (BT-25, BT-26) : les mêmes règles que les siens.
      if (!numeroAdmis(d.origine.numero)) refus.push(`Le numéro de la facture corrigée (${d.origine.numero}) ne peut pas être transmis.`)
      if (!anneeAdmise(d.origine.date_emission)) refus.push(`La date de la facture corrigée n’est pas une date admise ${BORNES}.`)
    }
  }
  if (f.periode_debut && f.periode_fin) {
    if (!anneeAdmise(f.periode_debut) || !anneeAdmise(f.periode_fin)) refus.push(`La période de la prestation porte une date qui n’est pas admise ${BORNES}.`)
    else if (f.periode_fin < f.periode_debut) refus.push('La période de la prestation finit avant de commencer.')
  }
  if (f.date_prestation && !anneeAdmise(f.date_prestation)) refus.push(`La date de la livraison ou de la prestation n’est pas une date admise ${BORNES}.`)

  for (const r of refusDeLAcompte(d, triees)) refus.push(r)
  const dejaPayee = refusDeLaCaseDejaPayee(d)
  if (dejaPayee) refus.push(dejaPayee)
  return refus
}

// Les deux refus que la base oppose à la case « déjà payée » (`enregistrer_facture`, préparée n° 44), mot pour mot : une
// facture qui les porterait ne viendrait que d'une écriture que la base aurait refusée, et le générateur ne lui choisit pas de
// cadre. lib/factureDejaPayee.ts les redit à l'écran, avant le clic.
export const REFUS_DE_LA_CASE_DEJA_PAYEE = Object.freeze({
  avoir: 'Un avoir ne se dit pas déjà payé : la case « déjà payée » est celle d’une facture.',
  reprise: 'Une facture qui reprend un acompte part sous le cadre « après acompte » (B4, S4 ou M4) : elle ne se dit pas déjà payée, '
    + 'aucun cadre de facturation ne disant les deux (DGFiP, règle G1.02).',
})

function refusDeLaCaseDejaPayee(d: DonneesCii): string | null {
  if (d.facture.deja_payee !== true) return null
  if (d.facture.type === 'avoir') return REFUS_DE_LA_CASE_DEJA_PAYEE.avoir
  return d.acompte.reprises.length > 0 ? REFUS_DE_LA_CASE_DEJA_PAYEE.reprise : null
}

// Ce que la remise d'une ligne empêche de transmettre (RL4). La base la juge déjà à l'enregistrement (préparée n° 42 :
// `enregistrer_facture`, la garde `garder_remises_des_lignes`) ; le générateur ne transmet pas pour autant ce qu'il lirait
// d'une autre forme : une remise de ligne a son montant (BR-41), en deux décimales au plus (BR-DEC-24 : un nombre entier de
// centimes), et un motif (BR-42) — celui que la facture imprime, sans code (RL-Q2 (A)) —, qui ne s'écrit pas vide ; elle ne se
// porte que sur une ligne au brut positif, qu'elle ne dépasse pas (le net va de zéro au brut : BR-27, un prix net jamais
// négatif, et la remise attachée à SA ligne, docs/conceptions/68-remise-par-ligne.md, § 3).
function refusDeLaRemise(f: Pick<FactureCii, 'type'>, l: LigneCii): string[] {
  const remise = l.remise_centimes ?? null
  const motif = l.remise_motif ?? null
  if (remise === null) return motif === null ? [] : ['un motif de remise sans montant de remise.']
  if (!Number.isSafeInteger(remise) || remise < 1) return ['le montant de sa remise n’est pas un nombre entier de centimes, d’un centime au moins.']
  const refus: string[] = []
  if (videAlEcriture(motif)) refus.push('le motif de sa remise manque.')
  const brut = centimesDeLaLigneRemisee(l.quantite, l.prix_unitaire_ht, l.taux_tva, f.type === 'avoir', null).ht
  if (!(brut > 0)) refus.push('une remise ne se porte que sur une ligne d’un montant positif.')
  else if (remise > brut) refus.push(`sa remise (${montant(remise).replace('.', ',')} €) dépasse son montant hors taxes (${montant(brut).replace('.', ',')} €).`)
  return refus
}

// Ce que l'acompte d'un devis empêche de transmettre : une marque illisible, une reprise qui ne dit pas l'acompte qu'elle
// reprend (son BG-3 manquerait), un acompte cité qu'aucune ligne ne reprend, une reprise qui ne se déduit pas.
function refusDeLAcompte(d: DonneesCii, triees: LigneCii[]): string[] {
  const { facture: f, acompte: a } = d
  const refus: string[] = []
  if (a.acompte === null) {
    refus.push('La marque d’acompte de la facture n’est pas lue : on ne sait pas si c’est une facture d’acompte (code 386), et elle ne peut pas être transmise.')
  } else if (a.acompte && f.type === 'avoir') {
    refus.push('Un avoir n’est jamais une facture d’acompte : sa marque contredit son type.')
  }
  if (f.type === 'avoir' && a.origineAcompte === null) {
    refus.push('La marque d’acompte de la facture corrigée n’est pas lue : on ne sait pas si l’avoir crédite un acompte (code 503) ou une facture (381).')
  }
  if (a.dateVersement !== null) {
    if (a.acompte === false) refus.push('Une date de versement n’appartient qu’à une facture d’acompte.')
    else if (a.acompte && !anneeAdmise(a.dateVersement)) refus.push(`La date du versement de l’acompte n’est pas une date admise ${BORNES}.`)
    else if (a.acompte && a.dateVersement > d.aujourdHui) {
      refus.push(`Le versement de l’acompte est daté du ${dateLisible(a.dateVersement)}, qui n’est pas encore arrivé.`)
    }
  }
  if (a.reprises.length === 0 && a.acomptesRepris.length === 0) return refus
  if (a.acompte === true) return [...refus, 'Une facture d’acompte ne reprend pas d’acompte.']
  if (f.type === 'avoir') {
    return [...refus, 'L’avoir d’une facture finale qui défait ses reprises d’acomptes ne se transmet pas encore : son cadre de facturation n’est pas tranché.']
  }
  if (a.acompte === null) return refus
  const doc = montantsDuDocument(f, triees, null).lignes
  const parId = new Map(a.acomptesRepris.map((r) => [r.id, r]))
  const cites = new Set<string>()
  for (const r of a.reprises) {
    const i = triees.findIndex((l) => l.ordre === r.ordre)
    if (i < 0) {
      refus.push('Une reprise d’acompte désigne une ligne que la facture n’a pas.')
      continue
    }
    const n = i + 1
    if (r.factureId === null) {
      refus.push(`Ligne ${n} : on ne sait pas quelle facture d’acompte elle reprend.`)
      continue
    }
    cites.add(r.factureId)
    const repris = parId.get(r.factureId)
    if (!repris) refus.push(`Ligne ${n} : la facture d’acompte qu’elle reprend n’est pas lue — sa référence (BG-3) manquerait.`)
    else if (repris.acompte !== true) refus.push(`Ligne ${n} : la facture qu’elle reprend (${repris.numero ?? 'sans numéro'}) n’est pas une facture d’acompte.`)
    if (doc[i].quantite >= 0) refus.push(`Ligne ${n} : la reprise d’un acompte se déduit — sa quantité doit être négative.`)
  }
  for (const r of a.acomptesRepris) {
    if (!cites.has(r.id)) refus.push(`L’acompte ${r.numero ?? '(sans numéro)'} est cité sans qu’aucune ligne de la facture ne le reprenne.`)
    else if (!r.numero || !numeroAdmis(r.numero)) refus.push(`Le numéro de l’acompte repris (${r.numero ?? 'aucun'}) ne peut pas être transmis.`)
    else if (!anneeAdmise(r.date_emission)) refus.push(`La date de l’acompte repris ${r.numero} n’est pas une date admise ${BORNES}.`)
  }
  return refus
}

// ── Écriture ───────────────────────────────────────────────────────────────────────────────────────────────────────

interface Noeud {
  nom: string
  attributs?: Record<string, string>
  texte?: string
  enfants?: (Noeud | null)[]
}

// Les caractères que XML 1.0 n'admet pas sont retirés, les autres échappés.
const HORS_DE_XML = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu
function echapper(t: string): string {
  return t
    .replace(HORS_DE_XML, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

const uneLigne = (t: string) => t.replace(/\s+/g, ' ').trim()
// Un texte que l'écriture viderait — des blancs et des caractères qu'`echapper` retire (un caractère de commande collé d'un
// PDF, une moitié de paire de substitution) — : son élément partirait vide (BR-25, BR-6, BR-7). Relecture FE2.
const videAlEcriture = (t: string | null | undefined) => uneLigne((t ?? '').replace(HORS_DE_XML, '')) === ''

function el(nom: string, contenu: string | (Noeud | null)[], attributs?: Record<string, string>): Noeud {
  return typeof contenu === 'string' ? { nom, attributs, texte: contenu } : { nom, attributs, enfants: contenu }
}

function serialiser(n: Noeud, profondeur: number): string {
  const retrait = '  '.repeat(profondeur)
  const attributs = Object.entries(n.attributs ?? {}).map(([k, v]) => ` ${k}="${echapper(v)}"`).join('')
  if (n.texte !== undefined) return `${retrait}<${n.nom}${attributs}>${echapper(n.texte)}</${n.nom}>`
  const enfants = (n.enfants ?? []).filter((e): e is Noeud => e !== null)
  if (enfants.length === 0) return `${retrait}<${n.nom}${attributs}/>`
  return [`${retrait}<${n.nom}${attributs}>`, ...enfants.map((e) => serialiser(e, profondeur + 1)), `${retrait}</${n.nom}>`].join('\n')
}

const date102 = (iso: string) => iso.slice(0, 10).replace(/-/g, '')

function dateCii(nom: string, iso: string, prefixe: 'udt' | 'qdt' = 'udt'): Noeud {
  return el(nom, [el(`${prefixe}:DateTimeString`, date102(iso), { format: '102' })])
}

function montant(c: number): string {
  const a = Math.abs(c)
  return `${c < 0 ? '-' : ''}${Math.floor(a / 100)}.${String(a % 100).padStart(2, '0')}`
}

function adresseCii(nom: string, adresse: AdresseStructuree, pays: string): Noeud {
  const lignes = adresse.lignes.length > 3 ? [...adresse.lignes.slice(0, 2), adresse.lignes.slice(2).join(', ')] : adresse.lignes
  return el(nom, [
    adresse.codePostal ? el('ram:PostcodeCode', adresse.codePostal) : null,
    lignes[0] ? el('ram:LineOne', lignes[0]) : null,
    lignes[1] ? el('ram:LineTwo', lignes[1]) : null,
    lignes[2] ? el('ram:LineThree', lignes[2]) : null,
    adresse.ville ? el('ram:CityName', adresse.ville) : null,
    el('ram:CountryID', pays),
  ])
}

const CADRES: Record<NatureOperation, string> = { biens: 'B1', services: 'S1', mixte: 'M1' }
// La facture définitive après acompte (G1.02) ; ni la facture d'acompte (386) ni son avoir (503) n'y vont (G1.60).
const CADRES_APRES_ACOMPTE: Record<NatureOperation, string> = { biens: 'B4', services: 'S4', mixte: 'M4' }
// La facture déjà payée (G1.02 : « Dépôt d'une facture de bien […], de prestation de service […], double déjà payée ») : celle
// dont la case est cochée (MANQ2-Q1 (A)) ; jamais un avoir, ni la finale qui reprend un acompte (`refusDeLaCaseDejaPayee`).
const CADRES_DEJA_PAYEE: Record<NatureOperation, string> = { biens: 'B2', services: 'S2', mixte: 'M2' }

// Le cadre de facturation (BT-23, règle G1.02) : le dépôt d'une facture de biens, de services, ou des deux. La facture
// définitive après acompte prend B4, S4 ou M4 (`CADRES_APRES_ACOMPTE`), la facture déjà payée B2, S2 ou M2
// (`cadreDUneFactureDejaPayee`) ; les cadres de sous-traitance ou de cotraitance ne sont pas modélisés.
export function cadreDeFacturation(nature: NatureOperation): string {
  return CADRES[nature]
}

export function cadreDUneFactureDejaPayee(nature: NatureOperation): string {
  return CADRES_DEJA_PAYEE[nature]
}

// L'option pour la TVA sur les débits ne vise que les prestations de services : sur une facture de biens seuls, elle
// ne dit rien (règle G1.43).
function optionDebitsApplicable(f: Pick<FactureCii, 'option_debits' | 'nature_operation'>): boolean {
  return f.option_debits === true && (f.nature_operation === 'services' || f.nature_operation === 'mixte')
}

export type ResultatCii = { xml: string; refus: [] } | { xml: null; refus: string[] }

// La facture en CII, ou ce qui l'empêche de l'être.
export function factureCii(d: DonneesCii): ResultatCii {
  const refus = refusEmission(d)
  if (refus.length > 0) return { xml: null, refus }
  const { facture: f, vendeur: v } = d
  const motifConnu = motifExoneration(v.statutTva, v.articleExoneration).motif
  const motif = motifConnu ? { code: motifConnu.code, texte: motifConnu.texte } : null
  const m = montantsDuDocument(f, d.lignes, motif)
  const sirenVendeur = sirenDe(v.siret) as string
  const siretClient = f.tiers_siret?.replace(/\s/g, '') || null
  // L'option pour les débits se dit dans chaque ventilation de TVA (règle G1.43, et S1.13 des spécifications : la même
  // valeur partout), dès que le prestataire a opté — comme la mention imprimée (11° bis), qui ne regarde pas les lignes.
  const debits = optionDebitsApplicable(f)
  // L'adresse de livraison n'existe que sur une facture de biens ou mixte : la base le garantit
  // (factures_emises_livraison_de_biens), et ses quatre champs vont ensemble (factures_emises_livraison_complete).
  const livraison = f.livraison_adresse && f.livraison_code_postal && f.livraison_ville && f.livraison_pays
    ? { lignes: [uneLigne(f.livraison_adresse)], codePostal: f.livraison_code_postal, ville: f.livraison_ville, pays: f.livraison_pays }
    : null
  // L'acompte d'un devis : la facture d'acompte (386), son avoir (503), la finale qui en reprend (380, cadre 4). Sans
  // acompte (`SANS_ACOMPTE_CII`), rien de ce qui suit ne change le document d'hier.
  const a = d.acompte
  const estAcompte = f.type === 'facture' && a.acompte === true
  const finale = f.type === 'facture' && a.reprises.length > 0
  const codeType = f.type === 'avoir' ? (a.origineAcompte === true ? '503' : '381') : estAcompte ? '386' : '380'
  const nature = f.nature_operation as NatureOperation
  // La case « déjà payée » (MANQ2-Q1 (A)) : le cadre B2, S2 ou M2 (G1.02), et — MANQ2Q1-Q1 (B), réponse du cabinet du
  // 12/12/2026 — le montant déjà payé (BT-113, `TotalPrepaidAmount`) au TTC, le net à payer (BT-115) à zéro, comme EN 16931
  // les définit (BR-CO-16 : BT-115 = BT-112 − BT-113 + BT-114, sans arrondi BT-114 ici). Jamais sur un avoir ni sur la finale qui
  // reprend un acompte : `refusDeLaCaseDejaPayee` les a refusés avant. Fausse ou absente, le document d'hier, sans BT-113.
  const payeeALEmission = f.deja_payee === true
  const cadre = finale ? CADRES_APRES_ACOMPTE[nature] : payeeALEmission ? cadreDUneFactureDejaPayee(nature) : cadreDeFacturation(nature)
  // BT-9 : la date du versement d'un acompte, quand elle diffère de celle de la facture ; sinon l'échéance.
  const versement = estAcompte && a.dateVersement && a.dateVersement !== f.date_emission ? a.dateVersement : null
  const echeance = f.type === 'facture' ? versement ?? f.date_echeance : null
  // Les acomptes que la finale reprend, du plus ancien au plus récent : le premier en BG-3, tous dans BT-20.
  const repris = finale
    ? [...a.acomptesRepris].sort((x, y) => {
      const cx = `${x.date_emission} ${x.numero as string}`
      const cy = `${y.date_emission} ${y.numero as string}`
      return cx < cy ? -1 : cx > cy ? 1 : 0
    })
    : []
  const cites = repris.map((r) => `${r.numero as string} du ${dateLisible(r.date_emission)}`)
  const conditions = f.type === 'avoir' && d.origine?.numero
    ? `Avoir sur la facture ${a.origineAcompte === true ? 'd’acompte ' : ''}${d.origine.numero} du ${dateLisible(d.origine.date_emission)}.`
    : finale
      ? `Facture définitive après ${cites.length > 1 ? `les acomptes ${cites.join(', ')}` : `l’acompte ${cites[0]}`}, repris en déduction.`
      : null
  const reference = f.type === 'avoir' && d.origine?.numero
    ? { numero: d.origine.numero, date: d.origine.date_emission }
    : finale ? { numero: repris[0].numero as string, date: repris[0].date_emission } : null

  // CE QUE LA FACTURE A FIGÉ (étape A7c). Sur une facture d'avant (`mentions_figees` faux ou absent), rien de ce qui suit
  // n'ajoute un octet au document d'hier : chaque élément neuf se lit sous `figee`. Les sources : le modèle sémantique et
  // la syntaxe CII des artefacts EN 16931 v1.3.16 (BT-13, BT-20, BT-21, BT-22, BG-16, BT-81, BT-84 à BT-86, BT-130,
  // BT-155 ; règles BR-49, BR-50, BR-61, BR-CL-08, BR-CL-16, BR-CL-23) ; l'annexe 7 v1.9 des spécifications externes de
  // la DGFiP (v3.2 du 30/04/2026), règle G1.52 : le code du sujet d'une note (BT-21) est de la liste UNTDID 4451, « en
  // particulier AAB » pour la mention de l'escompte, TXD et BLU pour l'assujetti unique et l'écotaxe. Elle ne nomme aucun
  // code pour les pénalités de retard ni pour l'indemnité forfaitaire, et l'annexe 1 v1.2 (BT-21, BT-22) ni le dossier
  // général non plus : ces deux mentions restent dans les conditions de paiement (BT-20), où les range l'art. L441-9 du
  // code de commerce, sans qu'un code soit choisi à la place de la DGFiP.
  const figee = f.mentions_figees === true
  const conditionsDuPapier = figee ? conditionsFigees(f) : null
  const textesDesConditions = conditionsDuPapier
    ? [conditionsDuPapier.moyen, conditionsDuPapier.penalites, conditionsDuPapier.indemnite].filter((x): x is string => x !== null)
    : []
  const termes = [conditions, ...textesDesConditions].filter((x): x is string => x !== null)
  const descriptionDesTermes = termes.length > 0 ? termes.join(' ') : null
  // Les instructions de paiement (BG-16) : le RIB CONFIRMÉ que la facture a figé, sous le moyen préféré (BT-81) — sans
  // moyen figé, l'instrument « non défini », jamais un virement supposé. L'IBAN (BT-84), le titulaire (BT-85) et le BIC
  // (BT-86) sont ceux que le papier imprime.
  const iban = figee && f.iban_imprime ? f.iban_imprime : null
  const codeDuMoyen = f.moyen_prefere ? MOYENS_DE_PAIEMENT_CII[f.moyen_prefere]?.code ?? MOYEN_NON_DEFINI : MOYEN_NON_DEFINI
  const triees = [...d.lignes].sort((x, y) => x.ordre - y.ordre)

  const lignes = m.lignes.map((l, i) => el('ram:IncludedSupplyChainTradeLineItem', [
    el('ram:AssociatedDocumentLineDocument', [el('ram:LineID', String(l.numero))]),
    el('ram:SpecifiedTradeProduct', [
      figee && triees[i].reference?.trim() ? el('ram:SellerAssignedID', uneLigne(triees[i].reference as string)) : null,
      el('ram:Name', uneLigne(l.libelle)),
    ]),
    el('ram:SpecifiedLineTradeAgreement', [
      el('ram:NetPriceProductTradePrice', [el('ram:ChargeAmount', decimal(l.prix, 6) as string)]),
    ]),
    el('ram:SpecifiedLineTradeDelivery', [el('ram:BilledQuantity', decimal(l.quantite, 4) as string, {
      unitCode: figee && triees[i].unite ? triees[i].unite as string : UNITE_GENERIQUE,
    })]),
    el('ram:SpecifiedLineTradeSettlement', [
      el('ram:ApplicableTradeTax', [
        el('ram:TypeCode', 'VAT'),
        el('ram:CategoryCode', l.categorie),
        el('ram:RateApplicablePercent', decimal(l.taux, 2) as string),
      ]),
      // La remise de la ligne (BG-27), à sa place dans le schéma CII D16B (LineTradeSettlementType : après la taxe et la
      // période, avant le total de la ligne) : un indicateur « faux » (une remise, non des frais, BG-28), son montant
      // (BT-136, `ActualAmount`) et son motif en texte (BT-139, `Reason`) ; ni base ni pourcentage (BT-137, BT-138 : RL-Q1
      // (A), le montant seul gardé), ni code (BT-140 : RL-Q2 (A)). Absente, rien n'est écrit : le fichier d'hier.
      l.remise
        ? el('ram:SpecifiedTradeAllowanceCharge', [
          el('ram:ChargeIndicator', [el('udt:Indicator', 'false')]),
          el('ram:ActualAmount', montant(l.remise.centimes)),
          el('ram:Reason', uneLigne(l.remise.motif)),
        ])
        : null,
      el('ram:SpecifiedTradeSettlementLineMonetarySummation', [el('ram:LineTotalAmount', montant(l.htCentimes))]),
    ]),
  ]))

  const document = el('rsm:CrossIndustryInvoice', [
    el('rsm:ExchangedDocumentContext', [
      el('ram:BusinessProcessSpecifiedDocumentContextParameter', [el('ram:ID', cadre)]),
      el('ram:GuidelineSpecifiedDocumentContextParameter', [el('ram:ID', PROFIL_EN16931)]),
    ]),
    el('rsm:ExchangedDocument', [
      el('ram:ID', f.numero as string),
      el('ram:TypeCode', codeType),
      dateCii('ram:IssueDateTime', f.date_emission),
      // Seules les mentions légales partent avec la facture (BT-22). Les notes n'y figurent pas, ni le motif d'un avoir
      // rangé avec elles : l'écran le dit en les saisissant, l'aperçu ne les imprime pas, l'acheteur n'en reçoit rien.
      // Elles ne sont pas internes pour autant : le client qui porte la case « Ventes » les lit (`ventes_du_client`).
      f.mentions_legales?.trim() ? el('ram:IncludedNote', [el('ram:Content', f.mentions_legales.trim())]) : null,
      // L'escompte figé, en note de sujet AAB (G1.52) : la mention que le papier imprime parmi les conditions de paiement.
      conditionsDuPapier?.escompte
        ? el('ram:IncludedNote', [el('ram:Content', conditionsDuPapier.escompte), el('ram:SubjectCode', 'AAB')])
        : null,
    ]),
    el('rsm:SupplyChainTradeTransaction', [
      ...lignes,
      el('ram:ApplicableHeaderTradeAgreement', [
        f.type_client === 'organisme_public' && f.code_service ? el('ram:BuyerReference', uneLigne(f.code_service)) : null,
        el('ram:SellerTradeParty', [
          el('ram:Name', uneLigne(v.nom as string)),
          el('ram:SpecifiedLegalOrganization', [el('ram:ID', sirenVendeur, { schemeID: SCHEMA_SIREN })]),
          adresseCii('ram:PostalTradeAddress', adresseStructuree(v.adresse), 'FR'),
          el('ram:URIUniversalCommunication', [el('ram:URIID', sirenVendeur, { schemeID: SCHEMA_ADRESSE_ELECTRONIQUE })]),
          el('ram:SpecifiedTaxRegistration', [el('ram:ID', v.numeroTva as string, { schemeID: 'VA' })]),
        ]),
        el('ram:BuyerTradeParty', [
          siretClient ? el('ram:GlobalID', siretClient, { schemeID: SCHEMA_SIRET }) : null,
          el('ram:Name', uneLigne(f.tiers_nom)),
          el('ram:SpecifiedLegalOrganization', [el('ram:ID', f.tiers_siren as string, { schemeID: SCHEMA_SIREN })]),
          adresseCii('ram:PostalTradeAddress', adresseStructuree(f.tiers_adresse), 'FR'),
          el('ram:URIUniversalCommunication', [
            el('ram:URIID', f.tiers_adresse_electronique ?? (f.tiers_siren as string), { schemeID: SCHEMA_ADRESSE_ELECTRONIQUE }),
          ]),
        ]),
        // Le numéro d'engagement d'un organisme public ; depuis A7a, le bon de commande de tout acheteur (BT-13), qu'une
        // facture figée transmet comme elle l'imprime.
        (figee || f.type_client === 'organisme_public') && f.numero_engagement
          ? el('ram:BuyerOrderReferencedDocument', [el('ram:IssuerAssignedID', uneLigne(f.numero_engagement))])
          : null,
      ]),
      el('ram:ApplicableHeaderTradeDelivery', [
        livraison
          ? el('ram:ShipToTradeParty', [adresseCii('ram:PostalTradeAddress', livraison, livraison.pays)])
          : null,
        f.date_prestation
          ? el('ram:ActualDeliverySupplyChainEvent', [dateCii('ram:OccurrenceDateTime', f.date_prestation)])
          : null,
      ]),
      el('ram:ApplicableHeaderTradeSettlement', [
        el('ram:InvoiceCurrencyCode', 'EUR'),
        iban
          ? el('ram:SpecifiedTradeSettlementPaymentMeans', [
            el('ram:TypeCode', codeDuMoyen),
            el('ram:PayeePartyCreditorFinancialAccount', [
              el('ram:IBANID', iban),
              f.titulaire_imprime?.trim() ? el('ram:AccountName', uneLigne(f.titulaire_imprime)) : null,
            ]),
            f.bic_imprime?.trim() ? el('ram:PayeeSpecifiedCreditorFinancialInstitution', [el('ram:BICID', f.bic_imprime.trim())]) : null,
          ])
          : null,
        ...m.groupes.map((g) => el('ram:ApplicableTradeTax', [
          el('ram:CalculatedAmount', montant(g.tvaCentimes)),
          el('ram:TypeCode', 'VAT'),
          g.motif ? el('ram:ExemptionReason', g.motif) : null,
          el('ram:BasisAmount', montant(g.baseCentimes)),
          el('ram:CategoryCode', g.categorie),
          g.codeMotif ? el('ram:ExemptionReasonCode', g.codeMotif) : null,
          debits ? el('ram:DueDateTypeCode', '5') : null,
          el('ram:RateApplicablePercent', decimal(g.taux, 2) as string),
        ])),
        f.periode_debut && f.periode_fin
          ? el('ram:BillingSpecifiedPeriod', [dateCii('ram:StartDateTime', f.periode_debut), dateCii('ram:EndDateTime', f.periode_fin)])
          : null,
        el('ram:SpecifiedTradePaymentTerms', [
          descriptionDesTermes ? el('ram:Description', descriptionDesTermes) : null,
          echeance ? dateCii('ram:DueDateDateTime', echeance) : null,
        ]),
        el('ram:SpecifiedTradeSettlementHeaderMonetarySummation', [
          el('ram:LineTotalAmount', montant(m.htCentimes)),
          el('ram:TaxBasisTotalAmount', montant(m.htCentimes)),
          el('ram:TaxTotalAmount', montant(m.tvaCentimes), { currencyID: 'EUR' }),
          el('ram:GrandTotalAmount', montant(m.ttcCentimes)),
          // BT-113 entre le total TTC et le net à payer, l'ordre du schéma CII D16B (TradeSettlementHeaderMonetarySummationType).
          payeeALEmission ? el('ram:TotalPrepaidAmount', montant(m.ttcCentimes)) : null,
          el('ram:DuePayableAmount', montant(payeeALEmission ? 0 : m.ttcCentimes)),
        ]),
        reference
          ? el('ram:InvoiceReferencedDocument', [
            el('ram:IssuerAssignedID', reference.numero),
            dateCii('ram:FormattedIssueDateTime', reference.date, 'qdt'),
          ])
          : null,
      ]),
    ]),
  ], { 'xmlns:rsm': NS.rsm, 'xmlns:qdt': NS.qdt, 'xmlns:ram': NS.ram, 'xmlns:udt': NS.udt })

  return { xml: `<?xml version="1.0" encoding="UTF-8"?>\n${serialiser(document, 0)}\n`, refus: [] }
}
// La facture telle que la base la garde, avec l'émetteur qu'elle a figé à sa validation.
export interface FactureEnBase extends FactureCii {
  emetteur_nom: string | null
  emetteur_siret: string | null
  emetteur_adresse: string | null
}

// Ce que le générateur reçoit, assemblé depuis la base — le même assemblage pour l'écran qui dit les refus avant le clic
// et pour les fonctions qui transmettent. Le vendeur est l'émetteur que la facture a figé. Une facture qui a figé ses
// mentions (A7a) transmet le statut de TVA, l'article d'exonération, la case du numéro et le numéro de TVA qu'elle a
// figés (`numero_tva_imprime`, que la base a calculé à la validation comme `numeroTvaImprime`) — jamais une valeur du
// dossier, qui a pu changer depuis. Une facture d'avant prend le statut du dossier aujourd'hui, et son numéro de TVA se
// calcule sur le SIREN figé ; un dossier en franchise ou exonéré n'a de numéro que si le cabinet l'a dit
// (`numero_tva_attribue`, décision du 08/10/2026) : sans cela, aucun n'est inventé, et `refusEmission` le réclame.
export interface DossierCii {
  statut_tva: StatutTva | null
  article_exoneration: ArticleExoneration | null
  numero_tva_attribue: boolean
}

export function donneesDeLaFacture(
  facture: FactureEnBase,
  lignes: LigneCii[],
  dossier: DossierCii,
  origine: OrigineCii | null,
  acompte: AcompteCii,
  aujourdHui: string,
): DonneesCii {
  const siren = sirenDe(facture.emetteur_siret)
  const sansNumero = (dossier.statut_tva === 'franchise' || dossier.statut_tva === 'exonere') && !dossier.numero_tva_attribue
  const tva = facture.mentions_figees === true
    ? {
      numeroTva: facture.numero_tva_imprime ?? null,
      numeroTvaAttribue: facture.numero_tva_attribue === true,
      statutTva: facture.statut_tva ?? null,
      articleExoneration: facture.article_exoneration ?? null,
    }
    : {
      numeroTva: !sansNumero && sirenValide(siren) ? numeroTvaFrancais(siren) : null,
      numeroTvaAttribue: dossier.numero_tva_attribue,
      statutTva: dossier.statut_tva,
      articleExoneration: dossier.article_exoneration,
    }
  return {
    facture,
    lignes,
    vendeur: {
      // Le nom que la facture imprime (FACT-Q5 (A), réponse du cabinet du 27/11/2026) : la dénomination figée d'une facture
      // figée, sinon `emetteur_nom` — une facture d'avant s'écrit à l'octet près comme hier.
      nom: nomDeLEmetteur(facture),
      siret: facture.emetteur_siret,
      adresse: facture.emetteur_adresse,
      ...tva,
    },
    origine,
    acompte,
    aujourdHui,
  }
}
// ── FIN COPIE factureCii ─────────────────────────────────────────────────────────────────────────────────────────────

// ── LE DESTINATAIRE QUI NE REÇOIT PAS DE FACTURE ÉLECTRONIQUE, DIT AVANT LE CLIC — HORS DE LA COPIE ──────────────────────
//
// Une facture à un particulier ou à un client établi hors de France ne passe pas par une plateforme agréée : l'opération
// relève de l'e-reporting (CGI, art. 290 A ; spécifications externes de la DGFiP). `refusEmission` le refuse déjà, et les
// fonctions qui transmettent avec lui (superpdp-emit, plateforme-agreee) ; la liste des factures n'avait que ce jugement-là
// pour le dire, dans la fenêtre, après le clic (démonstration rejouée, 04/12/2026). Ce refus ne tient qu'au destinataire :
// il se dit sur la ligne, le bouton désactivé. Ses mots sont ceux de `refusEmission`, mot pour mot — le test les confronte.
// Un destinataire non dit (`type_client` nul) reste à la fenêtre, qui le dit avec le reste.

/** Le refus de `refusEmission` qui ne tient qu'au destinataire de la facture, sinon `null`. */
export function refusDuDestinataire(f: Pick<FactureEmise, 'type_client'>): string | null {
  switch (f.type_client) {
    case 'non_assujetti':
      return 'Une facture à un particulier ne passe pas par la plateforme : l’opération se déclare par l’e-reporting.'
    case 'etranger':
      return 'Une facture à un client établi hors de France ne passe pas par la plateforme : l’opération se déclare par l’e-reporting.'
    default:
      return null
  }
}

// ── LA FACTURE REPRISE, ET L'AVOIR QUI LA CORRIGE (étape A8c6, ligne 51.5) — HORS DE LA COPIE ─────────────────────────────
//
// Une facture reprise de l'ancien logiciel (`importee`, A8a) n'a pas de CII à elle : son original, et sa transmission, vivent
// dans l'ancien logiciel, et l'application ne la réécrit pas — `refusEmission` la refuse déjà par son état (« Seule une
// facture validée se transmet »), et `refusDuCii` le dit sous ses vrais mots. L'avoir que l'application émet sur elle se
// transmet comme tout avoir : il cite la facture précédente (BG-3 : BT-25, son numéro ; BT-26, sa date) par le numéro et la
// date de l'ANCIEN LOGICIEL, tels qu'`importer_factures` les a repris — ceux que l'acheteur a reçus —, jamais un numéro de
// l'application ; un numéro que le format ne transmet pas, ou une date hors des bornes, se refuse avant le clic par les
// règles de BT-25 et BT-26 (`refusEmission`), plutôt que d'être réécrit. Le bloc copié dans les fonctions qui transmettent
// (superpdp-emit, plateforme-agreee) ne change pas : une facture et un avoir d'avant s'écrivent à l'octet près comme hier.

export const REFUS_CII_D_UNE_REPRISE = 'Cette facture est reprise de l’ancien logiciel : elle n’a pas de facture électronique de '
  + 'l’application — son original, et sa transmission, vivent dans l’ancien logiciel. Pour la corriger, un avoir de '
  + 'l’application, qui la cite par son numéro et sa date.'

// ── UNE FACTURE FIGÉE NE SE CORRIGE PAS DANS L'ONGLET TVA (cii#1, relecture adverse du 01/01/2027) — HORS DE LA COPIE ──────────
//
// Une facture validée depuis A7a fige son statut de TVA, son article d'exonération et la case du numéro de TVA (`mentions_figees`) :
// `donneesDeLaFacture` ne lit alors que ces valeurs, jamais celles du dossier. Les refus qui renvoient à l'onglet TVA (le statut à
// préciser, l'article manquant, la case du numéro de la règle G1.47) désignaient un remède qui ne change plus rien : le cabinet
// cochait la case, et le même refus revenait. Sur une facture figée, chacun se dit sous une phrase à lui (jourb-14#1, jourb-16#1,
// jourb-16#2, seconde relecture du même jour) : sa CAUSE mot pour mot, ce que la facture a figé, et le remède vrai pour ce cas —
// un avoir puis une nouvelle facture une fois l'onglet TVA réglé, sauf pour la règle G1.47 quand le dossier n'a pas de numéro, où
// rien ne la fera partir par la plateforme ; un AVOIR figé (il reprend les valeurs de sa facture quand elle les a figées) ne se
// voit jamais conseiller un avoir. Le bloc copié dans les fonctions qui transmettent ne change pas.

const FIGE_SANS_EFFET = 'et l’onglet TVA n’y change plus rien'
const FIGE_AVOIR = `${FIGE_SANS_EFFET} : rien ne le fera partir par la plateforme.`

export const REFUS_CII_FIGES = {
  statut: {
    cause: 'Le statut de TVA du dossier est à préciser',
    facture: 'Le statut de TVA du dossier est à préciser : cette facture a figé à sa validation l’absence de statut, '
      + `${FIGE_SANS_EFFET}. Une fois le statut choisi dans l’onglet TVA du dossier, elle se corrige par un avoir, puis une `
      + 'nouvelle facture.',
    avoir: `Le statut de TVA du dossier est à préciser : cet avoir a figé à sa validation l’absence de statut, ${FIGE_AVOIR}`,
  },
  article_exonere: {
    cause: 'Le dossier est exonéré sans article d’exonération',
    facture: 'Le dossier est exonéré sans article d’exonération : cette facture a figé à sa validation l’absence d’article, '
      + `${FIGE_SANS_EFFET}. Une fois l’article choisi dans l’onglet TVA du dossier, elle se corrige par un avoir, puis une `
      + 'nouvelle facture.',
    avoir: `Le dossier est exonéré sans article d’exonération : cet avoir a figé à sa validation l’absence d’article, ${FIGE_AVOIR}`,
  },
  article_redevable: {
    cause: 'Une ligne à 0 % d’un dossier redevable demande l’article de son exonération',
    facture: 'Une ligne à 0 % d’un dossier redevable demande l’article de son exonération : cette facture a figé à sa validation '
      + `ses lignes et l’absence d’article, ${FIGE_SANS_EFFET}. Elle se corrige par un avoir, puis une nouvelle facture, l’article `
      + 'choisi dans l’onglet TVA du dossier ou le taux corrigé.',
    avoir: 'Une ligne à 0 % d’un dossier redevable demande l’article de son exonération : cet avoir a figé à sa validation ses '
      + `lignes et l’absence d’article, ${FIGE_AVOIR}`,
  },
  g147: {
    cause: 'Le numéro de TVA intracommunautaire du dossier est nécessaire à une facture sans TVA (règle G1.47 de la DGFiP)',
    facture: 'Le numéro de TVA intracommunautaire du dossier est nécessaire à une facture sans TVA (règle G1.47 de la DGFiP) : '
      + `cette facture a figé à sa validation que le dossier n’en a pas, ${FIGE_SANS_EFFET}. S’il en a un, sa case se coche dans `
      + 'l’onglet TVA du dossier, puis la facture se corrige par un avoir et une nouvelle facture ; s’il n’en a pas, rien ne la '
      + 'fera partir par la plateforme : un avoir et une nouvelle facture se heurteraient au même refus.',
    avoir: 'Le numéro de TVA intracommunautaire du dossier est nécessaire à une facture sans TVA (règle G1.47 de la DGFiP) : '
      + `cet avoir a figé à sa validation que le dossier n’en a pas, ${FIGE_AVOIR}`,
  },
} as const

/** jourd-15#1 : le refus de l'article d'un exonéré quand la règle G1.47 refuse aussi la même facture figée (le dossier sans numéro
 *  de TVA) : l'avoir et la nouvelle facture ne se conseillent que sous la condition du numéro, comme le dit le refus G1.47. */
export const REFUS_CII_FIGE_ARTICLE_EXONERE_SANS_NUMERO = 'Le dossier est exonéré sans article d’exonération : cette facture a '
  + `figé à sa validation l’absence d’article, ${FIGE_SANS_EFFET}. Une fois l’article choisi dans l’onglet TVA du dossier, elle ne `
  + 'se corrige par un avoir, puis une nouvelle facture, que si le dossier a un numéro de TVA (règle G1.47) : sans lui, la nouvelle '
  + 'facture se heurterait au même refus.'

const renvoieALOngletTva = (refus: string) => refus.includes('l’onglet TVA du dossier')

/** La phrase d'un refus d'une facture ou d'un avoir figés qui renvoyait à l'onglet TVA ; un refus inconnu reste le sien. */
function refusFige(refus: string, type: FactureCii['type']): string {
  if (!renvoieALOngletTva(refus)) return refus
  const phrases = Object.values(REFUS_CII_FIGES).find((p) => refus.startsWith(`${p.cause} : `))
  if (!phrases) return refus
  return type === 'avoir' ? phrases.avoir : phrases.facture
}

/** Ce qui empêche de transmettre : une facture reprise, sous ses mots ; sinon le jugement des fonctions (`refusEmission`), dont les
 *  renvois à l'onglet TVA se disent, sur une facture figée, sous leur cause et le remède qui vaut pour elle (`REFUS_CII_FIGES`). */
export function refusDuCii(d: DonneesCii): string[] {
  if (estUneFactureReprise(d.facture)) return [REFUS_CII_D_UNE_REPRISE]
  const refus = refusEmission(d)
  if (d.facture.mentions_figees !== true) return refus
  const figes = [...new Set(refus.map((r) => refusFige(r, d.facture.type)))]
  return figes.includes(REFUS_CII_FIGES.g147.facture)
    ? figes.map((r) => r === REFUS_CII_FIGES.article_exonere.facture ? REFUS_CII_FIGE_ARTICLE_EXONERE_SANS_NUMERO : r)
    : figes
}

// ── Mentions imprimées ─────────────────────────────────────────────────────────────────────────────────────────────

export interface MentionImprimee {
  libelle: string
  texte: string
}

const NATURES: Record<NatureOperation, string> = {
  biens: 'Livraisons de biens',
  services: 'Prestations de services',
  mixte: 'Livraisons de biens et prestations de services',
}

const SIREN_LISIBLE = (siren: string) => siren.replace(/^(\d{3})(\d{3})(\d{3})$/, '$1 $2 $3')

// Les mentions que la facture imprimée doit porter depuis le décret du 7 octobre 2022 (CGI, ann. II, art. 242 nonies
// A, I) — le SIREN du client (1°), l'adresse de livraison (7° bis), la nature des opérations (8° bis), la date ou la
// période de l'opération quand elle diffère de la date de la facture (10°) et l'option pour les débits (11° bis) —, plus
// ce qu'un organisme public demande. Une mention qu'on n'a pas ne s'imprime pas : elle ne se devine pas.
export function mentionsImprimees(f: FactureEmise): MentionImprimee[] {
  const mentions: MentionImprimee[] = []
  if (f.tiers_siren) mentions.push({ libelle: 'SIREN du client', texte: SIREN_LISIBLE(f.tiers_siren) })
  if (f.nature_operation) mentions.push({ libelle: 'Opérations', texte: NATURES[f.nature_operation] })
  if (f.date_prestation) mentions.push({ libelle: 'Date de la livraison ou de la prestation', texte: formatDate(f.date_prestation) })
  if (f.periode_debut && f.periode_fin) {
    mentions.push({ libelle: 'Période', texte: `du ${formatDate(f.periode_debut)} au ${formatDate(f.periode_fin)}` })
  }
  if (f.livraison_adresse && f.livraison_code_postal && f.livraison_ville) {
    const pays = f.livraison_pays && f.livraison_pays !== 'FR' ? `, ${f.livraison_pays}` : ''
    mentions.push({
      libelle: 'Adresse de livraison',
      texte: `${uneLigne(f.livraison_adresse)}, ${f.livraison_code_postal} ${f.livraison_ville}${pays}`,
    })
  }
  if (optionDebitsApplicable(f)) mentions.push({ libelle: 'TVA', texte: 'Option pour le paiement de la taxe d’après les débits' })
  if (f.type_client === 'organisme_public') {
    if (f.code_service) mentions.push({ libelle: 'Code service', texte: f.code_service })
    if (f.numero_engagement) mentions.push({ libelle: 'Numéro d’engagement', texte: f.numero_engagement })
  }
  return mentions
}

// Le numéro de TVA intracommunautaire que la facture imprimée porte sous l'identité de l'émetteur (CGI, ann. II,
// art. 242 nonies A, I, 2°) : celui que porte la facture électronique, calculé du SIRET figé (`donneesDeLaFacture`) —
// et aucun pour un statut à préciser, qui ne dit pas si le dossier en a un : l'imprimer l'inventerait peut-être.
export function numeroTvaImprime(f: Pick<FactureEmise, 'emetteur_siret'>, dossier: DossierCii): string | null {
  if (dossier.statut_tva == null) return null
  if ((dossier.statut_tva === 'franchise' || dossier.statut_tva === 'exonere') && !dossier.numero_tva_attribue) return null
  const siren = sirenDe(f.emetteur_siret)
  return sirenValide(siren) ? numeroTvaFrancais(siren) : null
}
