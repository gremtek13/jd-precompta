// LE CATALOGUE DES RÔLES COMPTABLES ET LE PLAN PAR DÉFAUT D'UN DOSSIER (ligne 43, étape PC1, 10/10/2026).
//
// « L'entité établit un plan de comptes » (PCG, règlement ANC n° 2014-03 consolidé au 1er janvier 2026, art. 1011-5) :
// le plan est celui du DOSSIER. Les trente-deux comptes que l'application tient elle-même (lib/comptes.ts) — vingt-six
// depuis l'étape PC1, six de la vente facturée depuis l'étape VF4a — y sont des RÔLES — la banque, la TVA, les tiers, le compte de l'exploitant… — que la base décrit dans `roles_comptables`
// (migration plan_comptable_des_dossiers) et qu'un dossier réglera dans `plan_comptable_dossier` (étape PC4) ; un rôle
// qu'il ne règle pas prend son compte par défaut, celui d'aujourd'hui.
//
// Ce module est la copie de ce catalogue côté application, PURE : il ne lit rien et n'importe pas le client Supabase.
// `planComptable.test.ts` le confronte au texte de la migration, à lib/comptes.ts (le plan par défaut EST les
// constantes d'aujourd'hui), aux préfixes des comptes auxiliaires de lib/engagement.ts et à des défauts ÉPINGLÉS :
// changer le défaut d'un rôle existant changerait, sans un mot, les comptes de tout dossier qui ne le règle pas.
//
// LA BASE LE LIT depuis l'étape PC2 : les quatorze fonctions qui écrivent ou vérifient un compte de rôle le prennent par
// `compte_du_role` et `compte_du_dirigeant`. L'APPLICATION LE LIT depuis l'étape PC3 : la page d'un dossier lit son plan
// effectif avec lui (`plan_du_dossier`, `lireLePlanDuDossier` ci-dessous), et toute écriture qu'elle compose y prend ses
// comptes — par le modèle comptable du dossier (lib/engagement.ts), qui le porte, ou par un paramètre `plan` obligatoire.
// Sous le plan vide d'aujourd'hui, chaque rôle s'y lit à son défaut : rien ne change pour personne.

import { DIRIGEANT_AU_468_PREVU, racinesDuDirigeantNonAssocieSelon } from './dirigeantAu468'
import { ECARTS_DE_REGLEMENT_PREVUS, ROLES_DU_CHANGE, type CleRoleDuChange } from './rolesDuChange'
import { AUTRES_IMPOTS_DES_COTISATIONS_PREVUS, ROLE_AUTRES_IMPOTS, type CleRoleAutresImpots } from './autresImpotsDesCotisations'
import { ECRITURES_DES_SORTIES_PREVUES, ROLES_DE_LA_SORTIE, type CleRoleDeLaSortie } from './rolesDeLaSortie'
import { messageErreur } from './messageErreur'

/** Un rôle du catalogue, tel que `roles_comptables` le porte. */
export interface DefinitionRoleComptable {
  /** La clé du rôle (`roles_comptables.role`). */
  readonly role: string
  /** Les racines du PCG sous lesquelles son compte se tient : « Le numéro de chaque compte divisionnaire commence
   *  toujours par le numéro du compte ou sous-compte dont il constitue une subdivision » (art. 1131-1). */
  readonly racines: readonly string[]
  /** Le compte par défaut : la constante d'aujourd'hui. */
  readonly compteDefaut: string
  /** Le libellé par défaut, celui que l'application donne aujourd'hui (`LIBELLES_COMPTES`) ; NUL pour le capital et
   *  les deux comptes du résultat, que le report des soldes nomme lui-même. */
  readonly libelleDefaut: string | null
  /** Le préfixe des comptes auxiliaires (F, FI, C : lib/engagement.ts), pour les trois rôles de tiers seulement. */
  readonly prefixeAuxiliaireDefaut: string | null
  /** L'ordre d'affichage, de dix en dix. */
  readonly ordre: number
}

// LES SIX RÔLES DE LA VENTE FACTURÉE (chantier EC-Q3 ; conception, § 12) : le catalogue de la base les porte depuis la
// migration `source_de_la_vente` (étape VF2, en base et dans l'export depuis le 18/10/2026), aux rangs 270 à 320 — les
// intitulés de la nomenclature du PCG consolidé au 1er janvier 2026 (classes 4, 5, 6 et 7). Ils ENTRENT DANS
// `ROLES_COMPTABLES` à l'étape VF4a, avec la composition des écritures qui les emploie (lib/ecrituresVentesFacturees.ts) :
// la lecture du plan les exige désormais (`planDeLaReponse`), comme la base les rend depuis VF2 (`plan_du_dossier` rend
// une ligne par rôle du catalogue, trente-deux), et les comptes en dur les guettent (comptesEnDur.test.ts). Rien ne change
// pour un dossier : aucun plan n'est réglé, chacun se lit à son défaut, et rien n'écrit encore sur eux avant VF4b. La
// racine 4457 qu'évoquait la conception commencerait celle de la TVA collectée (44571), et 4458 celle du remboursement
// demandé (44583) : la TVA en attente se tient sous 44580 (le 445800 recommandé, EC3-Q6) et 44574 (le 445740 des cabinets
// qui le tiennent, EC3-Q6b), qu'aucune autre racine ne commence. planComptable.test.ts les confronte au texte de la
// migration, à l'empreinte du catalogue vivant que planComptable.sql exige, et aux règles du catalogue.
//
// LEUR LIBELLÉ vit dans le catalogue et dans `LIBELLES_DE_LA_VENTE_FACTUREE` (lib/comptes.ts). Deux des six comptes par
// défaut, le 706000 et le 627000, sont aussi ceux de deux CATÉGORIES COMMUNES (« Ventes / prestations », « Frais
// bancaires ») : la décision du cabinet du 20/10/2026 (VF4A-Q1) leur donne le nom du plan comptable général pour tout
// dossier, et ils entrent dans `LIBELLES_COMPTES` à l'étape VF4c2, avec le FEC qui porte leurs écritures — leur libellé y
// passe avant celui de la catégorie dans la balance, le FEC, la révision, la revue analytique et le lettrage
// (`libelleCompteTenu`). Les quatre autres les y rejoignent à l'étape VF4c3 (VF4C2-Q1) : rien d'autre ne change de nom.
export const ROLES_DE_LA_VENTE_FACTUREE = [
  { role: 'prestations_de_services', racines: ['706'], compteDefaut: '706000', libelleDefaut: 'Prestations de services', prefixeAuxiliaireDefaut: null, ordre: 270 },
  { role: 'ventes_de_biens', racines: ['701', '707'], compteDefaut: '707000', libelleDefaut: 'Ventes de marchandises', prefixeAuxiliaireDefaut: null, ordre: 280 },
  { role: 'tva_collectee_en_attente', racines: ['44580', '44574'], compteDefaut: '445800', libelleDefaut: "Taxes sur le chiffre d'affaires à régulariser ou en attente", prefixeAuxiliaireDefaut: null, ordre: 290 },
  { role: 'valeurs_a_l_encaissement', racines: ['511'], compteDefaut: '511000', libelleDefaut: "Valeurs à l'encaissement", prefixeAuxiliaireDefaut: null, ordre: 300 },
  { role: 'caisse', racines: ['53'], compteDefaut: '530000', libelleDefaut: 'Caisse', prefixeAuxiliaireDefaut: null, ordre: 310 },
  { role: 'services_bancaires', racines: ['627'], compteDefaut: '627000', libelleDefaut: 'Services bancaires et assimilés', prefixeAuxiliaireDefaut: null, ordre: 320 },
] as const satisfies readonly DefinitionRoleComptable[]

// Dans l'ordre du catalogue. Le dirigeant non associé se tient sous le 467, et aussi sous le 468 une fois la migration
// `dirigeant_au_468` en base (43-Q7, PC4-Q2 : lib/dirigeantAu468.ts, sous son drapeau) ; son défaut reste 467000.
export const ROLES_COMPTABLES = [
  { role: 'banque', racines: ['512'], compteDefaut: '512000', libelleDefaut: 'Banque', prefixeAuxiliaireDefaut: null, ordre: 10 },
  { role: 'tva_deductible', racines: ['44566'], compteDefaut: '445660', libelleDefaut: 'TVA déductible', prefixeAuxiliaireDefaut: null, ordre: 20 },
  { role: 'tva_immobilisations', racines: ['44562'], compteDefaut: '445620', libelleDefaut: 'TVA déductible sur immobilisations', prefixeAuxiliaireDefaut: null, ordre: 30 },
  { role: 'tva_collectee', racines: ['44571'], compteDefaut: '445710', libelleDefaut: 'TVA collectée', prefixeAuxiliaireDefaut: null, ordre: 40 },
  { role: 'tva_a_decaisser', racines: ['44551'], compteDefaut: '445510', libelleDefaut: 'TVA à décaisser', prefixeAuxiliaireDefaut: null, ordre: 50 },
  { role: 'credit_tva_a_reporter', racines: ['44567'], compteDefaut: '445670', libelleDefaut: 'Crédit de TVA à reporter', prefixeAuxiliaireDefaut: null, ordre: 60 },
  { role: 'remboursement_tva_demande', racines: ['44583'], compteDefaut: '445830', libelleDefaut: "Remboursement de taxes sur le chiffre d'affaires demandé", prefixeAuxiliaireDefaut: null, ordre: 70 },
  { role: 'arrondi_charge', racines: ['658'], compteDefaut: '658000', libelleDefaut: 'Pénalités et autres charges', prefixeAuxiliaireDefaut: null, ordre: 80 },
  { role: 'arrondi_produit', racines: ['758'], compteDefaut: '758000', libelleDefaut: 'Indemnités et autres produits', prefixeAuxiliaireDefaut: null, ordre: 90 },
  { role: 'fournisseurs', racines: ['401'], compteDefaut: '401000', libelleDefaut: 'Fournisseurs', prefixeAuxiliaireDefaut: 'F', ordre: 100 },
  { role: 'fournisseurs_immobilisations', racines: ['404'], compteDefaut: '404000', libelleDefaut: "Fournisseurs d'immobilisations", prefixeAuxiliaireDefaut: 'FI', ordre: 110 },
  { role: 'clients', racines: ['411'], compteDefaut: '411000', libelleDefaut: 'Clients', prefixeAuxiliaireDefaut: 'C', ordre: 120 },
  { role: 'exploitant', racines: ['108'], compteDefaut: '108000', libelleDefaut: "Compte de l'exploitant", prefixeAuxiliaireDefaut: null, ordre: 130 },
  { role: 'associe', racines: ['455'], compteDefaut: '455000', libelleDefaut: 'Associés — comptes courants', prefixeAuxiliaireDefaut: null, ordre: 140 },
  { role: 'autres_debiteurs_crediteurs', racines: racinesDuDirigeantNonAssocieSelon(DIRIGEANT_AU_468_PREVU), compteDefaut: '467000', libelleDefaut: 'Divers comptes débiteurs et produits à recevoir', prefixeAuxiliaireDefaut: null, ordre: 150 },
  { role: 'emprunt', racines: ['164'], compteDefaut: '164000', libelleDefaut: 'Emprunts auprès des établissements de crédit', prefixeAuxiliaireDefaut: null, ordre: 160 },
  { role: 'interets_emprunt', racines: ['6611'], compteDefaut: '661100', libelleDefaut: 'Intérêts des emprunts et dettes', prefixeAuxiliaireDefaut: null, ordre: 170 },
  { role: 'assurance_emprunt', racines: ['616'], compteDefaut: '616800', libelleDefaut: 'Assurance des emprunts', prefixeAuxiliaireDefaut: null, ordre: 180 },
  { role: 'cotisations_exploitant', racines: ['646'], compteDefaut: '646000', libelleDefaut: "Cotisations sociales personnelles de l'exploitant", prefixeAuxiliaireDefaut: null, ordre: 190 },
  { role: 'dotations_amortissements', racines: ['6811'], compteDefaut: '681100', libelleDefaut: 'Dotations aux amortissements des immobilisations', prefixeAuxiliaireDefaut: null, ordre: 200 },
  { role: 'indemnites_kilometriques', racines: ['6251'], compteDefaut: '625110', libelleDefaut: 'Indemnités kilométriques (barème)', prefixeAuxiliaireDefaut: null, ordre: 210 },
  { role: 'virements_internes', racines: ['58'], compteDefaut: '580000', libelleDefaut: 'Virements internes', prefixeAuxiliaireDefaut: null, ordre: 220 },
  { role: 'depots_cautionnements_verses', racines: ['275'], compteDefaut: '275000', libelleDefaut: 'Dépôts et cautionnements versés', prefixeAuxiliaireDefaut: null, ordre: 230 },
  { role: 'capital_individuel', racines: ['101'], compteDefaut: '101000', libelleDefaut: null, prefixeAuxiliaireDefaut: null, ordre: 240 },
  { role: 'resultat_benefice', racines: ['120'], compteDefaut: '120000', libelleDefaut: null, prefixeAuxiliaireDefaut: null, ordre: 250 },
  { role: 'resultat_perte', racines: ['129'], compteDefaut: '129000', libelleDefaut: null, prefixeAuxiliaireDefaut: null, ordre: 260 },
  ...ROLES_DE_LA_VENTE_FACTUREE,
] as const satisfies readonly DefinitionRoleComptable[]

export type CleRoleComptable = (typeof ROLES_COMPTABLES)[number]['role']

/** Un plan comptable : le compte de chaque rôle. Les deux rôles du change (lib/rolesDuChange.ts) et celui des autres impôts
 *  (lib/autresImpotsDesCotisations.ts) n'y sont que lus, le drapeau de leur migration levé : jusque-là, aucun plan ne les
 *  porte, et rien ne les lit. */
export type CleRoleDuPlan = CleRoleComptable | CleRoleDuChange | CleRoleAutresImpots | CleRoleDeLaSortie

/** Les rôles que la lecture du plan, et le modèle du cabinet, portent AUJOURD'HUI : ceux de l'application, plus les deux
 *  du change (lib/rolesDuChange.ts) le drapeau de leur migration levé, et celui des autres impôts
 *  (lib/autresImpotsDesCotisations.ts) le sien levé — l'ensemble que la base rend (`plan_du_dossier`, `modele_du_cabinet`).
 *  Les drapeaux se lisent à l'appel, jamais au chargement du module. */
export function rolesLusAuPlan(): readonly (DefinitionRoleComptable & { readonly role: CleRoleDuPlan })[] {
  // Les trois rôles de la sortie d'une immobilisation (lib/rolesDeLaSortie.ts), le drapeau de la migration n° 30 levé seulement :
  // baissé, la liste est celle d'hier, au même objet près.
  const deLaSortie = ECRITURES_DES_SORTIES_PREVUES ? ROLES_DE_LA_SORTIE : []
  if (!AUTRES_IMPOTS_DES_COTISATIONS_PREVUS) {
    if (deLaSortie.length === 0) return ECARTS_DE_REGLEMENT_PREVUS ? [...ROLES_COMPTABLES, ...ROLES_DU_CHANGE] : ROLES_COMPTABLES
    return [...ROLES_COMPTABLES, ...(ECARTS_DE_REGLEMENT_PREVUS ? ROLES_DU_CHANGE : []), ...deLaSortie]
  }
  return [...ROLES_COMPTABLES, ...(ECARTS_DE_REGLEMENT_PREVUS ? ROLES_DU_CHANGE : []), ROLE_AUTRES_IMPOTS, ...deLaSortie]
}

export type PlanComptable = Readonly<Record<CleRoleComptable, string>> & Readonly<Partial<Record<CleRoleDuChange, string>>>
  & Readonly<Partial<Record<CleRoleAutresImpots, string>>> & Readonly<Partial<Record<CleRoleDeLaSortie, string>>>

/** Les trois rôles de tiers, les seuls qui portent un préfixe de comptes auxiliaires. */
export type RoleDeTiers = Extract<(typeof ROLES_COMPTABLES)[number], { prefixeAuxiliaireDefaut: string }>['role']

// LE PLAN PAR DÉFAUT : celui de tout dossier qui ne règle rien, c'est-à-dire de tous aujourd'hui — `compte_du_role` le
// rend en base pour un rôle sans ligne.
export const PLAN_PAR_DEFAUT: PlanComptable = Object.freeze(
  Object.fromEntries(ROLES_COMPTABLES.map((r) => [r.role, r.compteDefaut])),
) as PlanComptable

// UN PLAN FICTIF où chaque rôle se tient sur un autre sous-compte que son défaut (conception, §5.1) : la banque au 512100,
// la TVA déductible au 445661… Les étapes suivantes feront tourner sous lui chaque test d'un module qui compose ou lit un
// compte de rôle : une constante oubliée y écrirait un 512000 que le test refuserait. Chaque compte y est un compte que
// la garde du plan accepte (six chiffres sous une racine du rôle), aucun n'égale son défaut, et deux rôles n'y partagent
// jamais un compte, même à des zéros près (art. 1131-2) — `planComptable.test.ts` le vérifie,
// supabase/essais/planComptable.sql le fait écrire et relire par la base, et supabase/essais/laBaseLitLePlan.sql le pose
// pour éprouver les quatorze fonctions de la base que l'étape PC2 fait lire dans le plan d'un dossier.
export const PLAN_DECALE: PlanComptable = Object.freeze({
  banque: '512100',
  tva_deductible: '445661',
  tva_immobilisations: '445621',
  tva_collectee: '445711',
  tva_a_decaisser: '445511',
  credit_tva_a_reporter: '445671',
  remboursement_tva_demande: '445831',
  arrondi_charge: '658100',
  arrondi_produit: '758100',
  fournisseurs: '401100',
  fournisseurs_immobilisations: '404100',
  clients: '411100',
  exploitant: '108100',
  associe: '455100',
  autres_debiteurs_crediteurs: '467100',
  emprunt: '164100',
  interets_emprunt: '661110',
  assurance_emprunt: '616810',
  cotisations_exploitant: '646100',
  dotations_amortissements: '681110',
  indemnites_kilometriques: '625111',
  virements_internes: '580100',
  depots_cautionnements_verses: '275100',
  capital_individuel: '101100',
  resultat_benefice: '120100',
  resultat_perte: '129100',
  // Les six de la vente facturée (étape VF4a) : les comptes que supabase/essais/planComptable.sql écrit depuis VF2.
  prestations_de_services: '706100',
  ventes_de_biens: '707100',
  tva_collectee_en_attente: '445801',
  valeurs_a_l_encaissement: '511100',
  caisse: '531000',
  services_bancaires: '627100',
})

/** Les préfixes des comptes auxiliaires du plan fictif, distincts entre eux et de ceux du catalogue. */
export const PREFIXES_DECALES: Readonly<Record<RoleDeTiers, string>> = Object.freeze({
  fournisseurs: 'FO',
  fournisseurs_immobilisations: 'IM',
  clients: 'CL',
})

// CE QUE LA GARDE DU PLAN EXIGE d'une ligne, recopié de `garder_plan_comptable_dossier` et confronté à son texte par le
// test : un compte de SIX chiffres (hypothèse Q5 : une autre réponse du cabinet remplacerait la garde et cette forme
// ensemble) qui commence par une racine du rôle, un préfixe d'une à cinq lettres majuscules ou chiffres. L'étape PC4 en
// tirera les refus qu'elle dira avant le clic.
export const FORME_COMPTE_DE_ROLE = /^[0-9]{6}$/
export const FORME_PREFIXE_AUXILIAIRE = /^[A-Z0-9]{1,5}$/

/** Le rôle du catalogue, ou `undefined` pour une clé qu'il ne connaît pas. */
export function definitionDuRole(role: string): DefinitionRoleComptable | undefined {
  return ROLES_COMPTABLES.find((r) => r.role === role)
}

/** Vrai quand `compte` commence par l'une des racines que le catalogue donne au rôle. */
export function sousUneRacineDuRole(role: CleRoleComptable, compte: string): boolean {
  return (definitionDuRole(role)?.racines ?? []).some((racine) => compte.startsWith(racine))
}

/** Deux numéros qui ne diffèrent que par leurs zéros de fin désignent le même compte global (PCG, art. 1131-2). */
export function memeCompteAuxZerosPres(a: string, b: string): boolean {
  return a.replace(/0+$/, '') === b.replace(/0+$/, '')
}

// ── Le plan lu avec le dossier (étape PC3) ────────────────────────────────────────────────────────────────────────────

/** Ce que rend la fonction `plan_du_dossier` de la base : une ligne par rôle (rôle, compte, libellé, préfixe, origine). */
export interface ReponseDuPlan {
  data: unknown
  error: unknown
}

/** Le libellé de chaque rôle dans le plan du dossier, sinon celui du catalogue ; nul quand ni l'un ni l'autre n'en
 *  donne (le capital et les deux comptes du résultat, que le report des soldes nomme lui-même). */
export type LibellesDuPlan = Readonly<Record<CleRoleComptable, string | null>> & Readonly<Partial<Record<CleRoleDuChange, string | null>>>
  & Readonly<Partial<Record<CleRoleAutresImpots, string | null>>> & Readonly<Partial<Record<CleRoleDeLaSortie, string | null>>>

/** Le préfixe des comptes auxiliaires de chaque rôle de tiers dans le plan du dossier, sinon celui du catalogue. */
export type PrefixesDuPlan = Readonly<Record<RoleDeTiers, string>>

/** Le plan d'un dossier tel que l'application le lit : entier — ses comptes, ses libellés et ses préfixes (conception,
 *  § 3.9) —, ou rien, avec le motif. */
export type LectureDuPlan =
  | { plan: PlanComptable; libelles: LibellesDuPlan; prefixes: PrefixesDuPlan; motif: null }
  | { plan: null; motif: string }

/** Les trois rôles de tiers du catalogue, dans son ordre. */
const ROLES_DE_TIERS: readonly RoleDeTiers[] = ROLES_COMPTABLES.flatMap((r) => (r.prefixeAuxiliaireDefaut === null ? [] : [r.role]))

/**
 * Le plan effectif d'un dossier, depuis la réponse de `plan_du_dossier` (migration plan_comptable_des_dossiers) : la
 * fonction de la base qui dit, rôle par rôle, la ligne que le dossier règle, sinon le défaut du catalogue — le même
 * `coalesce` que `compte_du_role`, que les quatorze fonctions qui vérifient une écriture lisent depuis l'étape PC2.
 * L'application compose donc avec le plan que la base vérifiera, jamais avec une copie.
 *
 * LE PLAN EST ENTIER OU IL N'EST PAS : une écriture composée sur un rôle qu'on n'a pas lu partirait à son défaut, peut-être
 * un autre compte que celui du dossier. Un refus, une réponse illisible, un rôle du catalogue de l'application absent (la
 * réponse vide comprise : le vide ne s'affirme pas), un rôle deux fois, un compte hors de la forme que la garde du plan
 * exige ou hors des racines de son rôle ne rendent AUCUN plan, et leur motif. Un rôle que la base connaît et que
 * l'application ignore (un catalogue plus récent qu'elle) est sans conséquence : elle n'y écrit pas.
 *
 * Deux rôles ne peuvent pas y partager un compte : chacun se tient sous ses racines, et aucune racine du catalogue n'en
 * commence une autre (`planComptable.test.ts`).
 *
 * LE LIBELLÉ ET LE PRÉFIXE DES AUXILIAIRES (conception, § 3.9) : la fonction les rend avec le compte, au même `coalesce`
 * (le réglage du dossier, sinon le catalogue). Une ligne qui ne les porte pas — la colonne absente, ou d'un autre type
 * qu'un texte ou nul — rend le plan illisible : rien n'est inventé à leur place. Un rôle de tiers sans préfixe de la forme
 * que la garde exige, deux rôles de tiers au même préfixe (deux natures de tiers partageraient un auxiliaire) ou un
 * préfixe sur un rôle qui n'est pas de tiers (la garde le refuse) le rendent illisible aussi.
 */
export function planDeLaReponse(reponse: ReponseDuPlan): LectureDuPlan {
  if (reponse.error) {
    return { plan: null, motif: `plan comptable refusé : ${messageErreur(reponse.error, 'raison inconnue')}` }
  }
  if (!Array.isArray(reponse.data)) return { plan: null, motif: 'plan comptable illisible' }
  const lus = new Map<string, string>()
  const libellesLus = new Map<string, string | null>()
  const prefixesLus = new Map<string, string | null>()
  const texteOuNul = (v: unknown): v is string | null => v === null || typeof v === 'string'
  for (const ligne of reponse.data as unknown[]) {
    if (ligne === null || typeof ligne !== 'object') return { plan: null, motif: 'plan comptable illisible' }
    const champs = ligne as Record<string, unknown>
    const { role, compte } = champs
    if (typeof role !== 'string' || typeof compte !== 'string') return { plan: null, motif: 'plan comptable illisible' }
    if (lus.has(role)) return { plan: null, motif: `plan comptable illisible : le rôle « ${role} » y paraît deux fois` }
    const { libelle, prefixe_auxiliaire: prefixe } = champs
    if (!('libelle' in champs) || !('prefixe_auxiliaire' in champs) || !texteOuNul(libelle) || !texteOuNul(prefixe)) {
      return { plan: null, motif: `plan comptable illisible : le libellé ou le préfixe du rôle « ${role} » n’est pas lu` }
    }
    lus.set(role, compte)
    libellesLus.set(role, libelle)
    prefixesLus.set(role, prefixe)
  }
  const absents = ROLES_COMPTABLES.filter((r) => !lus.has(r.role)).map((r) => r.role)
  if (absents.length > 0) {
    return {
      plan: null,
      motif: `plan comptable incomplet : ${absents.length} rôle(s) sur ${ROLES_COMPTABLES.length} absent(s) (${absents.join(', ')})`,
    }
  }
  for (const { role } of ROLES_COMPTABLES) {
    const compte = lus.get(role)!
    if (!FORME_COMPTE_DE_ROLE.test(compte) || !sousUneRacineDuRole(role, compte)) {
      return { plan: null, motif: `plan comptable illisible : « ${compte} » n’est pas un compte du rôle « ${role} »` }
    }
  }
  for (const { role } of ROLES_COMPTABLES) {
    const prefixe = prefixesLus.get(role) ?? null
    const deTiers = (ROLES_DE_TIERS as readonly string[]).includes(role)
    if (deTiers && prefixe === null) {
      return { plan: null, motif: `plan comptable illisible : le rôle « ${role} » n’a pas de préfixe d’auxiliaire` }
    }
    if (deTiers ? !FORME_PREFIXE_AUXILIAIRE.test(prefixe!) : prefixe !== null) {
      return { plan: null, motif: `plan comptable illisible : « ${prefixe} » n’est pas un préfixe d’auxiliaire du rôle « ${role} »` }
    }
  }
  const prefixes = Object.fromEntries(ROLES_DE_TIERS.map((role) => [role, prefixesLus.get(role)!])) as Record<RoleDeTiers, string>
  if (new Set(Object.values(prefixes)).size !== ROLES_DE_TIERS.length) {
    return { plan: null, motif: 'plan comptable illisible : deux rôles de tiers y partagent un préfixe d’auxiliaire' }
  }
  // LES DEUX RÔLES DU CHANGE (ligne 31, lib/rolesDuChange.ts) : exigés le drapeau de leur migration levé, sous une de
  // leurs racines et sans préfixe ; ignorés sinon, comme tout rôle que la lecture ne connaît pas.
  const duChange = ECARTS_DE_REGLEMENT_PREVUS ? ROLES_DU_CHANGE : []
  const changeAbsents = duChange.filter((r) => !lus.has(r.role)).map((r) => r.role)
  if (changeAbsents.length > 0) {
    return { plan: null, motif: `plan comptable incomplet : ${changeAbsents.length} rôle(s) du change absent(s) (${changeAbsents.join(', ')})` }
  }
  for (const r of duChange) {
    const compte = lus.get(r.role)!
    if (!FORME_COMPTE_DE_ROLE.test(compte) || !r.racines.some((racine) => compte.startsWith(racine))) {
      return { plan: null, motif: `plan comptable illisible : « ${compte} » n’est pas un compte du rôle « ${r.role} »` }
    }
    if ((prefixesLus.get(r.role) ?? null) !== null) {
      return { plan: null, motif: `plan comptable illisible : « ${prefixesLus.get(r.role)} » n’est pas un préfixe d’auxiliaire du rôle « ${r.role} »` }
    }
  }
  // LE RÔLE DES AUTRES IMPÔTS (EXP58-Q6, lib/autresImpotsDesCotisations.ts) : exigé le drapeau de sa migration levé, sous une
  // de ses racines et sans préfixe ; ignoré sinon, comme tout rôle que la lecture ne connaît pas.
  if (AUTRES_IMPOTS_DES_COTISATIONS_PREVUS) {
    const r = ROLE_AUTRES_IMPOTS
    if (!lus.has(r.role)) return { plan: null, motif: `plan comptable incomplet : le rôle des autres impôts est absent (${r.role})` }
    const compte = lus.get(r.role)!
    if (!FORME_COMPTE_DE_ROLE.test(compte) || !r.racines.some((racine) => compte.startsWith(racine))) {
      return { plan: null, motif: `plan comptable illisible : « ${compte} » n’est pas un compte du rôle « ${r.role} »` }
    }
    if ((prefixesLus.get(r.role) ?? null) !== null) {
      return { plan: null, motif: `plan comptable illisible : « ${prefixesLus.get(r.role)} » n’est pas un préfixe d’auxiliaire du rôle « ${r.role} »` }
    }
  }
  // LES TROIS RÔLES DE LA SORTIE D'UNE IMMOBILISATION (SORTIE3, lib/rolesDeLaSortie.ts) : exigés le drapeau de la migration n° 30
  // levé, sous une de leurs racines et sans préfixe ; ignorés sinon, comme tout rôle que la lecture ne connaît pas.
  if (ECRITURES_DES_SORTIES_PREVUES) {
    const absents = ROLES_DE_LA_SORTIE.filter((r) => !lus.has(r.role)).map((r) => r.role)
    if (absents.length > 0) {
      return { plan: null, motif: `plan comptable incomplet : ${absents.length} rôle(s) de la sortie d’une immobilisation absent(s) (${absents.join(', ')})` }
    }
    for (const r of ROLES_DE_LA_SORTIE) {
      const compte = lus.get(r.role)!
      if (!FORME_COMPTE_DE_ROLE.test(compte) || !r.racines.some((racine) => compte.startsWith(racine))) {
        return { plan: null, motif: `plan comptable illisible : « ${compte} » n’est pas un compte du rôle « ${r.role} »` }
      }
      if ((prefixesLus.get(r.role) ?? null) !== null) {
        return { plan: null, motif: `plan comptable illisible : « ${prefixesLus.get(r.role)} » n’est pas un préfixe d’auxiliaire du rôle « ${r.role} »` }
      }
    }
  }
  const lusAuPlan = rolesLusAuPlan()
  const plan = Object.fromEntries(lusAuPlan.map((r) => [r.role, lus.get(r.role)!])) as PlanComptable
  const libelles = Object.fromEntries(lusAuPlan.map((r) => [r.role, libellesLus.get(r.role)!])) as LibellesDuPlan
  return { plan: Object.freeze(plan), libelles: Object.freeze(libelles), prefixes: Object.freeze(prefixes), motif: null }
}

/**
 * Le plan tel que la page d'un dossier le lit : `lireLePlanDuDossier(supabase.rpc('plan_du_dossier', { p_dossier_id }))`.
 * La requête est ATTENDUE ici, et son erreur lue (ecrituresVerifiees.test.ts compte tout `.rpc(` comme une écriture
 * possible, et nomme ce consommateur) ; une requête qui lève tombe du côté signalé, comme un refus — jamais un plan par
 * défaut supposé. Ce module reste pur : il reçoit la requête, il n'importe pas le client.
 */
export async function lireLePlanDuDossier(requete: PromiseLike<ReponseDuPlan>): Promise<LectureDuPlan> {
  try {
    return planDeLaReponse(await requete)
  } catch (erreur) {
    return planDeLaReponse({ data: null, error: erreur })
  }
}

// ── Le compte du dirigeant (conception, § 3.6) ────────────────────────────────────────────────────────────────────────

/**
 * Les rôles qu'un dossier en ENGAGEMENT peut choisir pour son dirigeant (`dossiers.compte_notes_de_frais`) : le compte
 * courant d'associé, le compte de l'exploitant, ou le 467 d'un dirigeant non associé (PCG, art. 1211-10 et 1214-46). En
 * trésorerie, le dirigeant est toujours le rôle `exploitant`.
 */
export const ROLES_DU_DIRIGEANT = ['associe', 'exploitant', 'autres_debiteurs_crediteurs'] as const satisfies readonly CleRoleComptable[]

export type RoleDuDirigeant = (typeof ROLES_DU_DIRIGEANT)[number]

/**
 * Le rôle du dirigeant dont `compte` est le compte DANS CE PLAN, ou null. Le compte du dirigeant d'un dossier n'est plus
 * l'un de trois numéros écrits dans l'application : c'est le compte de l'un de ces trois rôles du plan du dossier, et un
 * compte qu'aucun ne porte n'est pas un compte du dirigeant (lib/engagement.ts, `modeleDuDossier`). La base le borne
 * encore aux trois défauts (`dossiers_compte_notes_de_frais_check`) : l'étape PC4 remplacera cette contrainte (Q4).
 */
export function roleDuDirigeant(plan: PlanComptable, compte: string): RoleDuDirigeant | null {
  return ROLES_DU_DIRIGEANT.find((role) => plan[role] === compte) ?? null
}
