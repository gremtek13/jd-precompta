import { classeDuCompte, type LigneBalance } from './balanceImport'
import { CAISSE_EXPORTEE, texteCaisseNegative } from './caisse'
import { formatMoney } from './format'
import {
  ROLES_COMPTABLES, memeCompteAuxZerosPres, rolesLusAuPlan, sousUneRacineDuRole, type CleRoleComptable, type PlanComptable,
} from './planComptable'
import { PLAN_DEPUIS_LA_BALANCE_PREVU, type RoleHorsDeLaLecture } from './planDepuisLaBalance'
import type { OuvertureBanque } from './planTresorerie'
import type { ANouveau } from './types'

// Les À-NOUVEAUX d'un dossier repris d'un autre logiciel : les soldes des comptes de bilan à la
// reprise, tirés de la balance que `balanceImport.ts` lit et contrôle. C'est ce que la balance
// reprise devient — décision du cabinet du 26/09/2026 (ligne 29 de la feuille de route), préférée à
// une comparaison ou à une simple référence affichée.
//
// CE QUE ÇA CHANGE : sans eux, un dossier repris part de ZÉRO. Le solde de la banque ne compte que
// les écritures passées dans l'application, donc la trésorerie, la situation intermédiaire et le plan
// qu'on montre à une banque partent d'un chiffre faux dès que le compte existait avant la reprise.
//
// Pur, sans accès à la base : il prépare ce qu'`enregistrer_a_nouveaux` écrira et le montre d'abord.
// Cinq règles, et chacune répare une façon de se tromper sans le voir :
//
//   - **Seuls les comptes de bilan s'ouvrent** (classes 1 à 5). Une charge ou un produit appartient à
//     l'exercice qui l'a porté ; la reporter ferait compter l'année précédente dans la suivante.
//   - **Le résultat de l'exercice précédent** — les classes 6 et 7 d'une balance d'avant clôture — est
//     repris en 120 (bénéfice) ou 129 (perte), EN ATTENTE D'AFFECTATION. L'application ne décide pas de
//     son affectation (compte de l'exploitant, associés…) : c'est l'arbitrage du cabinet. Sur une
//     balance d'après clôture, les classes 6 et 7 sont soldées et cette ligne n'existe pas.
//   - **La classe 8 doit être soldée**, sinon on refuse. Des engagements hors bilan se compensent
//     entre eux ; un solde qui reste est le signe d'écritures de clôture (891, « bilan de clôture »),
//     qui retirent les comptes de bilan de la balance — les ouvrir tels quels déséquilibrerait tout.
//   - **Un compte de banque de la balance est ramené au compte banque de l'application** (512000), et
//     un compte de TVA écrit sur une autre longueur à son équivalent (44566 → 445660). Sans ça, le FEC
//     porterait l'ouverture de la banque sur un compte et ses mouvements sur un autre, et le solde de
//     trésorerie ignorerait l'ouverture. L'application ne tient qu'UN compte banque : plusieurs
//     comptes 512… de la balance y sont donc réunis, et l'écran le dit (`rapproches`).
//   - **Au centime près**, en centimes entiers. `controlerBalance` tolère un centime d'arrondi
//     d'export pour dire « équilibrée » ; des à-nouveaux, eux, doivent l'être exactement, sans quoi le
//     FEC de l'exercice s'ouvrirait déséquilibré. La base refuse d'ailleurs le contraire.
//
// UNE LIGNE PAR LIGNE DE BALANCE, jamais regroupées : chaque à-nouveau garde le numéro lu dans le
// fichier (`compteOrigine`), et c'est ce qui permet de dire d'où il vient.

/** Une ligne d'à-nouveau telle qu'elle partira à `enregistrer_a_nouveaux`. */
export interface LigneANouveau {
  compte: string
  /** Le numéro lu dans la balance ; nul pour le résultat, que l'application calcule. */
  compteOrigine: string | null
  libelle: string
  sens: 'debit' | 'credit'
  montant: number
}

export interface PreparationANouveaux {
  /** Tout ce qui sera écrit, résultat compris. */
  lignes: LigneANouveau[]
  /** La ligne du résultat de l'exercice précédent, aussi présente dans `lignes` ; nulle s'il est nul. */
  resultat: LigneANouveau | null
  /** Comptes de la balance repris sous le numéro d'un compte de l'application. */
  rapproches: { compteOrigine: string; libelle: string; compte: string }[]
  /** Comptes de la balance repris sous LEUR numéro, alors que l'application écrit ce qu'ils portent sous un autre
   *  (`compte`) : elle n'y écrira pas, et leur solde ne s'y soldera pas (`compteQueLApplicationEcrit`). */
  nonRanges: { compteOrigine: string; libelle: string; compte: string }[]
  /** Comptes de bilan soldés : rien à ouvrir. */
  soldes: number
  /** Comptes de classe 8, écartés : hors bilan. */
  classe8: number
  totalDebit: number
  totalCredit: number
  /** Non nul : ces à-nouveaux ne peuvent PAS être enregistrés, et la phrase dit pourquoi. */
  refus: string | null
}

// Les chiffres qui comptent d'un numéro de compte : les zéros de fin ne sont qu'une longueur
// d'affichage, propre à chaque logiciel (44566, 445660 et 44566000 sont le même compte).
const significatif = (compte: string) => compte.replace(/0+$/, '')

/**
 * Le compte de l'application sous lequel reprendre un compte lu dans une balance : tout 512… sur la banque du PLAN du
 * dossier, et, à des zéros près, sa TVA déductible et sa TVA collectée (lib/planComptable.ts) ; tout 53… sur la caisse du
 * plan, quand la caisse est en base (`CAISSE_EXPORTEE`).
 */
export function compteDeLApplication(numero: string, plan: PlanComptable): string {
  return compteDeLApplicationSelon(numero, plan, CAISSE_EXPORTEE)
}

// LA CAISSE REPRISE (ligne 26.6, étape C2 ; conception de la caisse, § 5, « la reprise ») : l'ouverture de la caisse est
// le 53 des à-nouveaux, et la base ne lit que celui du compte de la caisse du PLAN (`premier_jour_negatif_de_la_caisse`).
// Un 531000 ou un 5300000 de la balance, repris sous son numéro, ouvrirait une caisse que l'application ne verrait pas :
// la caisse partirait de zéro, et ses premières sorties se refuseraient. Tout compte 53… se range donc sur la caisse du
// plan, comme tout 512… sur la banque — plusieurs comptes de caisse de la balance y sont réunis, et l'écran le dit
// (`rapproches`). Le drapeau baissé, rien ne change : la caisse n'est pas en base, et la reprise d'hier reste.
export function compteDeLApplicationSelon(numero: string, plan: PlanComptable, caisseEnBase: boolean): string {
  const compte = numero.trim()
  if (compte.startsWith('512')) return plan.banque
  if (caisseEnBase && compte.startsWith('53')) return plan.caisse
  return [plan.banque, plan.tva_deductible, plan.tva_collectee].find((c) => significatif(c) === significatif(compte)) ?? compte
}

// LES AUTRES COMPTES QUE L'APPLICATION ÉCRIT ELLE-MÊME, sous la racine que le plan comptable leur donne (PCG 2026, art.
// 1121-1) : la TVA que liquident ses déclarations, les tiers et le dirigeant de l'engagement, l'emprunt de ses échéances,
// le capital et le résultat de son report, et les deux comptes de bilan qu'elle propose pour un mouvement. La reprise
// n'en range AUCUN — seuls la banque et, à des zéros près, le 44566 et le 44571 le sont (`compteDeLApplication`) : un
// 4455100 de la balance s'ouvre sous ce numéro, quand le paiement de la TVA écrit au 445510, et le compte ne se solde
// jamais ; un 164100 garde le capital restant, quand les échéances écrivent au 164000. Ranger ces comptes est une étape de
// la ligne 43 (le plan comptable du dossier, proposé depuis la balance) : d'ici là, l'écran le DIT, sans rien changer à ce
// qui s'écrit. Le compte d'un rôle est celui du PLAN du dossier.
const COMPTES_DE_ROLE: readonly { racine: string; role: CleRoleComptable }[] = [
  { racine: '44551', role: 'tva_a_decaisser' },
  { racine: '44562', role: 'tva_immobilisations' },
  { racine: '44566', role: 'tva_deductible' },
  { racine: '44567', role: 'credit_tva_a_reporter' },
  { racine: '44571', role: 'tva_collectee' },
  { racine: '44583', role: 'remboursement_tva_demande' },
  { racine: '401', role: 'fournisseurs' },
  { racine: '404', role: 'fournisseurs_immobilisations' },
  { racine: '411', role: 'clients' },
  { racine: '108', role: 'exploitant' },
  { racine: '455', role: 'associe' },
  { racine: '467', role: 'autres_debiteurs_crediteurs' },
  { racine: '164', role: 'emprunt' },
  { racine: '101', role: 'capital_individuel' },
  { racine: '120', role: 'resultat_benefice' },
  { racine: '129', role: 'resultat_perte' },
  { racine: '275', role: 'depots_cautionnements_verses' },
  { racine: '58', role: 'virements_internes' },
]

// Les comptes d'immobilisation et d'amortissement, que l'application écrit sur le compte de la nature d'un bien et sur
// celui qui s'en déduit, à six chiffres sans leurs zéros de fin (lib/amortissements.ts) : un 2183 ou un 2818300 de la
// balance est le 218300 ou le 281830 qu'elle écrirait.
const FAMILLES_DES_BIENS = /^(20|21|28)/

/**
 * Le compte sous lequel l'application écrit ce que porte ce compte de la balance, quand elle l'écrit elle-même et ailleurs
 * que sous ce numéro ; nul sinon. Le compte d'un rôle pour un compte sous sa racine, la forme à six chiffres pour un compte
 * de bien. La banque, la TVA déductible et la TVA collectée « à des zéros près » sont déjà rangées par la reprise.
 */
export function compteQueLApplicationEcrit(numero: string, plan: PlanComptable): string | null {
  return compteQueLApplicationEcritSelon(numero, plan, CAISSE_EXPORTEE)
}

export function compteQueLApplicationEcritSelon(numero: string, plan: PlanComptable, caisseEnBase: boolean): string | null {
  const compte = numero.trim()
  if (compteDeLApplicationSelon(compte, plan, caisseEnBase) !== compte) return null
  const role = COMPTES_DE_ROLE.find((r) => compte.startsWith(r.racine))
  const ecrit = role ? plan[role.role]
    : FAMILLES_DES_BIENS.test(compte) ? significatif(compte).padEnd(6, '0')
      : null
  return ecrit != null && ecrit !== compte ? ecrit : null
}

// PC6 — LES À-NOUVEAUX RANGÉS SUR LE PLAN DU DOSSIER (ligne 43 ; conception, § 3.8.2), derrière
// `PLAN_DEPUIS_LA_BALANCE_PREVU` (lib/planDepuisLaBalance.ts). TOUT compte de la balance égal à un compte de rôle « à des
// zéros près » (PCG, art. 1131-2) prend le numéro du rôle — le 4455100 s'ouvre au 445510 que solde le paiement de la TVA,
// le 1640000 au 164000 des échéances —, et non plus la banque et deux comptes de TVA seulement ; tout 512… va à la banque du
// plan et tout 53… à sa caisse, réunis et dits, comme hier. Avec plusieurs comptes bancaires (MCB), la banque du plan est
// celle du compte PRINCIPAL : un autre compte bancaire reçoit son ouverture de l'écriture qui l'éclate au relevé du 31
// décembre (MCB5g, qui lit l'ouverture au 512 du rôle et l'exige entière). Un autre sous-compte sous la racine d'un rôle (un
// second 401…, un 164200) s'ouvre tel quel, et la reprise dit que l'application n'y écrira pas. La migration
// `plan_depuis_la_balance` (en production depuis le 04/12/2026, 294) fait refuser à `enregistrer_a_nouveaux` les trois cas que ce rangement ne laisse jamais passer
// (`refusDUnANouveau`) : un 512… hors de la banque du plan, un 53… hors de sa caisse, l'équivalent non égal.
//
// L'ÉQUIVALENT SE JUGE SUR TOUS LES RÔLES DE LA BASE (04/12/2026) : le refus de la migration joint `roles_comptables` entier,
// le `personnel` des notes de frais compris (B7, en production le 03/12/2026), que la lecture du plan de l'application ne
// porte pas encore. Les rôles hors de cette lecture, LUS de `plan_du_dossier` (lib/planDepuisLaBalance.ts,
// `rolesHorsDeLaLecture`), sont un paramètre obligatoire du rangement : sans eux, le 4210000 d'une balance s'ouvrait sous son
// numéro et se faisait refuser au clic.

/** Les comptes de rôle que la base compare à des zéros près : ceux du plan lu, et ceux des rôles hors de sa lecture. */
function comptesDesRolesDeLaBase(plan: PlanComptable, horsDeLaLecture: readonly RoleHorsDeLaLecture[]): { role: string; compte: string }[] {
  return [
    ...rolesLusAuPlan().flatMap((r) => { const compte = plan[r.role]; return compte === undefined ? [] : [{ role: r.role as string, compte }] }),
    ...horsDeLaLecture.map((r) => ({ role: r.role, compte: r.compte })),
  ]
}

/** Le compte sous lequel la reprise ouvre ce compte de la balance, rangé sur le plan du dossier (PC6). */
export function compteRangeSurLePlan(numero: string, plan: PlanComptable, horsDeLaLecture: readonly RoleHorsDeLaLecture[]): string {
  const compte = numero.trim()
  if (compte.startsWith('512')) return plan.banque
  if (compte.startsWith('53')) return plan.caisse
  return comptesDesRolesDeLaBase(plan, horsDeLaLecture).find((r) => memeCompteAuxZerosPres(r.compte, compte))?.compte ?? compte
}

/**
 * Sous le rangement de PC6 : le compte de rôle sous la racine duquel ce compte de la balance s'ouvre sans être lui (un
 * second 401…), ou la forme à six chiffres d'un compte de bien ; nul sinon. Les racines sont celles du catalogue de
 * l'application, qui dit où ELLE écrit : un rôle hors de sa lecture (le personnel) n'y reçoit aucune de ses écritures.
 */
export function compteQueLApplicationEcritSurLePlan(numero: string, plan: PlanComptable,
  horsDeLaLecture: readonly RoleHorsDeLaLecture[]): string | null {
  const compte = numero.trim()
  if (compteRangeSurLePlan(compte, plan, horsDeLaLecture) !== compte) return null
  const role = ROLES_COMPTABLES.find((r) => sousUneRacineDuRole(r.role, compte))
  const ecrit = role ? plan[role.role]
    : FAMILLES_DES_BIENS.test(compte) ? significatif(compte).padEnd(6, '0')
      : null
  return ecrit != null && ecrit !== compte ? ecrit : null
}

/**
 * Ce qu'`enregistrer_a_nouveaux` refuse d'un compte d'à-nouveau depuis la migration `plan_depuis_la_balance` (294), dans son
 * ordre et à ses mots (planDepuisLaBalance.test.ts les confronte au texte de la migration) ; nul s'il passe. Le
 * rangement de PC6 n'en produit aucun : c'est sa garde, que les tests rejouent sur des balances fictives.
 */
export function refusDUnANouveau(compte: string, plan: PlanComptable, horsDeLaLecture: readonly RoleHorsDeLaLecture[]): string | null {
  if (!/^[1-5][0-9]{2,}$/.test(compte)) return null
  if (compte.startsWith('512') && compte !== plan.banque) {
    return `Le compte « ${compte} » de ces à-nouveaux est une banque (512…) sans être celle du plan de ce dossier (« ${plan.banque} ») : toute banque de la balance s’ouvre sur la banque du plan, réunie.`
  }
  if (compte.startsWith('53') && compte !== plan.caisse) {
    return `Le compte « ${compte} » de ces à-nouveaux est une caisse (53…) sans être celle du plan de ce dossier (« ${plan.caisse} ») : toute caisse de la balance s’ouvre sur la caisse du plan, réunie.`
  }
  const role = comptesDesRolesDeLaBase(plan, horsDeLaLecture).find((r) => r.compte !== compte && memeCompteAuxZerosPres(r.compte, compte))
  return role
    ? `Le compte « ${compte} » de ces à-nouveaux est, à des zéros près, le compte « ${role.compte} » du rôle « ${role.role} » dans le plan de ce dossier : il s’ouvre sous ce numéro.`
    : null
}

/** Le refus d'une reprise rangée sur le plan sans les rôles hors de sa lecture : ils ne sont pas lus, rien ne se prépare. */
export const REFUS_SANS_LES_ROLES_HORS_DE_LA_LECTURE = 'Les comptes des rôles que la base tient hors de la lecture du plan '
  + '(le personnel des notes de frais) n’ont pas été lus : les à-nouveaux ne se rangent pas sans eux. Rechargez la page.'

const enCentimes = (montant: number) => Math.round(montant * 100)

/**
 * Le libellé du résultat d'un exercice EN ATTENTE D'AFFECTATION, en 120 (bénéfice) ou 129 (perte). Le même pour la
 * reprise d'une balance et pour le report des soldes d'un exercice validé (lib/reportDesSoldes.ts), que la base écrit
 * mot pour mot (`soldes_a_reporter`).
 */
export function libelleDuResultat(exercice: number, benefice: boolean): string {
  return `Résultat de l’exercice ${exercice} (${benefice ? 'bénéfice' : 'perte'}), en attente d’affectation`
}

/** La date des à-nouveaux qui ouvrent un exercice : son 1er janvier, les exercices étant civils. */
export function dateOuverture(exercice: number): string {
  return `${exercice}-01-01`
}

// Le plan du dossier décide où la reprise range la banque et la TVA, et sur quels comptes elle ouvre le résultat d'avant.
// `horsDeLaLecture` : les rôles que la base porte hors de la lecture du plan, LUS (lib/planDepuisLaBalance.ts) — la reprise
// d'hier ne les lit pas (nul) ; celle de PC6 ne se prépare pas sans eux.
export function preparerANouveaux(balance: readonly LigneBalance[], exerciceOuvert: number, plan: PlanComptable,
  horsDeLaLecture: readonly RoleHorsDeLaLecture[] | null): PreparationANouveaux {
  return preparerANouveauxSelonLesDrapeaux(balance, exerciceOuvert, plan, CAISSE_EXPORTEE, PLAN_DEPUIS_LA_BALANCE_PREVU, horsDeLaLecture)
}

/**
 * La reprise selon les deux drapeaux : la caisse en base, et le rangement sur le plan (PC6). Rangée sur le plan sans les
 * rôles hors de sa lecture (nuls : pas lus), elle porte un refus — jamais un rangement qui en oublierait un, que la base
 * refuserait au clic ; la carte de la balance ne la prépare d'ailleurs qu'une fois ces rôles lus.
 */
export function preparerANouveauxSelonLesDrapeaux(balance: readonly LigneBalance[], exerciceOuvert: number, plan: PlanComptable,
  caisseEnBase: boolean, surLePlan: boolean, horsDeLaLecture: readonly RoleHorsDeLaLecture[] | null): PreparationANouveaux {
  if (!surLePlan) return preparerANouveauxSelon(balance, exerciceOuvert, plan, caisseEnBase)
  if (horsDeLaLecture === null) {
    return { ...preparerANouveauxSurLePlanSelon(balance, exerciceOuvert, plan, caisseEnBase, []), refus: REFUS_SANS_LES_ROLES_HORS_DE_LA_LECTURE }
  }
  return preparerANouveauxSurLePlanSelon(balance, exerciceOuvert, plan, caisseEnBase, horsDeLaLecture)
}

/**
 * La reprise rangée sur le plan du dossier (PC6) : tout compte de rôle à des zéros près — ceux du plan lu et ceux des rôles
 * hors de sa lecture —, tout 512… et tout 53….
 */
export function preparerANouveauxSurLePlanSelon(balance: readonly LigneBalance[], exerciceOuvert: number, plan: PlanComptable,
  caisseEnBase: boolean, horsDeLaLecture: readonly RoleHorsDeLaLecture[]): PreparationANouveaux {
  return preparerAvec(balance, exerciceOuvert, plan, caisseEnBase,
    (numero) => compteRangeSurLePlan(numero, plan, horsDeLaLecture),
    (numero) => compteQueLApplicationEcritSurLePlan(numero, plan, horsDeLaLecture))
}

// LA CAISSE N'OUVRE JAMAIS AU CRÉDIT (PCG, art. 1215-53 : « Son solde est soit débiteur soit nul. »). La caisse en base, la
// base refuse une ouverture qui la rendrait négative (`garder_la_caisse`, le geste `ouverture_au_credit`) ; la reprise le
// dit avant le clic, sous les mots de la base : le premier compte de caisse lu au crédit, le jour de l'ouverture, et le
// solde de la caisse ce jour-là — celui de tous les comptes de caisse de la balance réunis. Un crédit qu'un débit couvre
// passe : la base juge le solde, à la fin de la transaction.
export function preparerANouveauxSelon(balance: readonly LigneBalance[], exerciceOuvert: number, plan: PlanComptable,
  caisseEnBase: boolean): PreparationANouveaux {
  return preparerAvec(balance, exerciceOuvert, plan, caisseEnBase,
    (numero) => compteDeLApplicationSelon(numero, plan, caisseEnBase), (numero) => compteQueLApplicationEcritSelon(numero, plan, caisseEnBase))
}

function preparerAvec(balance: readonly LigneBalance[], exerciceOuvert: number, plan: PlanComptable, caisseEnBase: boolean,
  ranger: (numero: string) => string, ecritAilleurs: (numero: string) => string | null): PreparationANouveaux {
  const lignes: LigneANouveau[] = []
  const rapproches: PreparationANouveaux['rapproches'] = []
  const nonRanges: PreparationANouveaux['nonRanges'] = []
  // Débit − crédit, en centimes.
  let resultat = 0
  let soldeClasse8 = 0
  let classe8 = 0
  let soldes = 0

  for (const l of balance) {
    const classe = classeDuCompte(l.compte)
    const net = enCentimes(l.debit) - enCentimes(l.credit)
    if (classe === 6 || classe === 7) {
      resultat += net
      continue
    }
    if (classe === 8) {
      classe8++
      soldeClasse8 += net
      continue
    }
    // `lireBalance` ne rend que des numéros du PCG : ce cas ne se produit pas, mais un compte qu'on ne
    // sait pas classer ne s'ouvre pas au jugé.
    if (classe === null) continue
    if (net === 0) {
      soldes++
      continue
    }
    const origine = l.compte.trim()
    const compte = ranger(origine)
    if (compte !== origine) rapproches.push({ compteOrigine: origine, libelle: l.libelle, compte })
    const ecrit = ecritAilleurs(origine)
    if (ecrit) nonRanges.push({ compteOrigine: origine, libelle: l.libelle, compte: ecrit })
    lignes.push({
      compte,
      compteOrigine: origine,
      libelle: l.libelle,
      sens: net > 0 ? 'debit' : 'credit',
      montant: Math.abs(net) / 100,
    })
  }

  const ligneResultat: LigneANouveau | null = resultat === 0 ? null : {
    compte: resultat < 0 ? plan.resultat_benefice : plan.resultat_perte,
    compteOrigine: null,
    libelle: libelleDuResultat(exerciceOuvert - 1, resultat < 0),
    sens: resultat < 0 ? 'credit' : 'debit',
    montant: Math.abs(resultat) / 100,
  }
  if (ligneResultat) lignes.push(ligneResultat)

  const totalDebit = lignes.filter((l) => l.sens === 'debit').reduce((s, l) => s + enCentimes(l.montant), 0)
  const totalCredit = lignes.filter((l) => l.sens === 'credit').reduce((s, l) => s + enCentimes(l.montant), 0)

  const caisse = caisseEnBase ? lignes.filter((l) => l.compte === plan.caisse) : []
  const soldeCaisse = caisse.reduce((s, l) => s + (l.sens === 'debit' ? 1 : -1) * enCentimes(l.montant), 0)
  const caisseAuCredit = caisse.find((l) => l.sens === 'credit')

  let refus: string | null = null
  if (soldeClasse8 !== 0) {
    refus = `Les comptes de classe 8 de cette balance ne sont pas soldés (${formatMoney(Math.abs(soldeClasse8) / 100)}) : `
      + 'ce sont probablement des écritures de clôture (891, « bilan de clôture »), qui retirent les comptes '
      + 'de bilan de la balance. Reprenez la balance d’avant ces écritures.'
  } else if (totalDebit !== totalCredit) {
    refus = `Les à-nouveaux ne s’équilibrent pas au centime (écart de ${formatMoney(Math.abs(totalDebit - totalCredit) / 100)}) : `
      + 'la balance elle-même n’est pas exactement équilibrée. Un centime d’arrondi suffit à fausser '
      + 'l’ouverture du FEC — reprenez l’export avant de l’enregistrer.'
  } else if (lignes.length === 0) {
    refus = 'Aucun solde à reprendre : tous les comptes de bilan de cette balance sont soldés.'
  } else if (soldeCaisse < 0 && caisseAuCredit) {
    refus = texteCaisseNegative('ouverture_au_credit', enCentimes(caisseAuCredit.montant), dateOuverture(exerciceOuvert), soldeCaisse)
  }

  return {
    lignes,
    resultat: ligneResultat,
    rapproches,
    nonRanges,
    soldes,
    classe8,
    totalDebit: totalDebit / 100,
    totalCredit: totalCredit / 100,
    refus,
  }
}

// Le solde du compte banque à l'ouverture. Des à-nouveaux SANS ligne de banque disent quand même
// quelque chose : la banque était soldée à la reprise — un zéro CONNU, pas une absence de donnée.
// D'où un solde nul plutôt que `null`, qui voudrait dire « pas d'ouverture ».
//
// Une seule date par dossier, la base le garantit (trigger `a_nouveaux_une_seule_ouverture`) : la
// première ligne la porte pour toutes.
//
// La banque est celle du PLAN du dossier (ligne 43, conception § 2.4), paramètre obligatoire : sous un plan qui la tient
// au 512100, une recherche au compte par défaut ne trouverait aucune ligne et dirait « banque soldée », en silence. ET LE 512
// PROPRE DE CHAQUE COMPTE BANCAIRE (MCB5, quatrième partie) : `banque` est l'ensemble des comptes de la banque du dossier
// (`banqueDesLecteurs`, lib/banqueDuMouvement.ts), le rôle seul drapeau baissé. L'ouverture d'un exercice qui suit un
// exercice validé à plusieurs 512 porte un solde reporté par compte : la trésorerie est leur somme.
export function ouvertureBanque(aNouveaux: readonly ANouveau[], banque: ReadonlySet<string>): OuvertureBanque | null {
  if (aNouveaux.length === 0) return null
  const centimes = aNouveaux
    .filter((a) => banque.has(a.compte))
    .reduce((s, a) => s + (a.sens === 'debit' ? 1 : -1) * enCentimes(a.montant), 0)
  return { date: aNouveaux[0].date, solde: centimes / 100 }
}

// Le libellé d'écriture d'un à-nouveau, le même dans le FEC et dans la piste d'audit : il porte le
// numéro de la balance d'origine quand l'application l'a repris sous un autre — c'est la seule trace
// de ce rapprochement une fois le fichier parti.
export function libelleEcritureANouveau(a: ANouveau): string {
  const origine = a.compte_origine && a.compte_origine !== a.compte ? `${a.compte_origine} ` : ''
  return `À-nouveau ${origine}${a.libelle}`.trim()
}
