import type { LigneANouveau } from './aNouveaux'
import { formatMoney } from './format'
import { accorder } from './pluriel'
import { rolesLusAuPlan, type CleRoleComptable, type CleRoleDuPlan } from './planComptable'
import {
  planRetenu,
  rolesDuPlanLu,
  type ChoixDuPlan,
  type EcarteDuRole,
  type LigneDuPlanReglee,
  type PlanLu,
  type PropositionDuRole,
  type RoleHorsDeLaLecture,
} from './planDepuisLaBalance'

// LES MOTS ET L'ÉTAT DE LA CARTE DE LA BALANCE QUAND LA REPRISE PROPOSE LE PLAN (ligne 43, étape PC6 ; derrière
// `PLAN_DEPUIS_LA_BALANCE_PREVU`). Pur : la règle est celle de lib/planDepuisLaBalance.ts, jamais recopiée ici — l'écran
// en dit l'état (à choisir, à régler, à jour) et ce qui change, la lecture et l'écriture vivent dans
// lib/planDepuisLaBalanceLecture.ts.

// Les trois rôles sans libellé au catalogue (le report des soldes les nomme lui-même) : l'écran les nomme quand même.
const NOMS_SANS_LIBELLE: Partial<Record<CleRoleComptable, string>> = {
  capital_individuel: 'Capital individuel',
  resultat_benefice: 'Résultat de l’exercice (bénéfice)',
  resultat_perte: 'Résultat de l’exercice (perte)',
}

/** Le nom d'un rôle à l'écran : son libellé du catalogue. */
export function nomDuRole(role: CleRoleDuPlan): string {
  const definition = rolesLusAuPlan().find((r) => r.role === role)
  return definition?.libelleDefaut ?? NOMS_SANS_LIBELLE[role as CleRoleComptable] ?? role
}

/** Un compte et son libellé, tels qu'un rôle les tient. */
export interface CompteTenu {
  compte: string
  libelle: string | null
}

export interface ChangementDuPlan {
  role: CleRoleDuPlan
  avant: CompteTenu
  apres: CompteTenu
}

/**
 * Ce que le plan ENTIER du clic change au plan lu, rôle par rôle : un rôle absent de `comptes` revient au catalogue (c'est
 * ce que fait `regler_plan_du_dossier`), un libellé nul est celui du catalogue. Le préfixe des auxiliaires, que
 * `planRetenu` garde tel qu'il est lu, ne change pas. Les rôles comparés sont ceux que `planRetenu` envoie
 * (`rolesDuPlanLu` : les deux du change compris, le drapeau de leur migration levé) : la confirmation nomme tout ce que le
 * clic change, un compte du change remis au catalogue compris.
 */
export function changementsDuPlan(comptes: readonly LigneDuPlanReglee[], lu: PlanLu): ChangementDuPlan[] {
  return rolesDuPlanLu(lu).flatMap((definition) => {
    const ligne = comptes.find((c) => c.role === definition.role)
    const apres: CompteTenu = { compte: ligne?.compte ?? definition.compteDefaut, libelle: ligne?.libelle ?? definition.libelleDefaut }
    const avant: CompteTenu = { compte: lu.plan[definition.role]!, libelle: lu.libelles[definition.role] ?? null }
    return apres.compte === avant.compte && apres.libelle === avant.libelle ? [] : [{ role: definition.role, avant, apres }]
  })
}

export type EtatDuPlanPropose =
  /** Un choix que le module refuse : sa phrase, dite avant le clic. */
  | { etat: 'refus'; refus: string }
  /** Des rôles où la balance porte plusieurs comptes et où le cabinet n'a pas encore choisi. */
  | { etat: 'a_choisir'; roles: CleRoleDuPlan[] }
  /** Le plan retenu diffère du plan lu : le clic l'envoie. */
  | { etat: 'a_regler'; comptes: LigneDuPlanReglee[]; changements: ChangementDuPlan[] }
  /** Le plan lu tient déjà ce que le cabinet retient : les à-nouveaux se rangent sur lui. */
  | { etat: 'a_jour' }
  /** Les à-nouveaux du dossier ne sont pas encore revenus : rien ne s'affirme ni ne s'offre avant leur retour. */
  | { etat: 'lecture'; phrase: string }

/**
 * L'état du plan proposé : un rôle « au choix » demande un choix explicite (un des comptes de la balance, ou `null` pour
 * garder le plan), puis le refus de `planRetenu`, puis ce qui change. Les à-nouveaux ne se rangent que sur un plan à jour.
 *
 * `horsDeLaLecture` : les rôles que la base porte hors de la lecture du plan (lib/planDepuisLaBalance.ts), lus. Le plan
 * ENTIER que le clic envoie ne les nomme pas : `regler_plan_du_dossier` retire toute ligne du dossier avant d'écrire les
 * siennes, et remettrait au catalogue celui que le dossier règle, sans que la confirmation le nomme. Le clic se refuse
 * donc tant qu'un tel rôle est réglé ; garder le plan du dossier, rôle par rôle, le laisse intact.
 *
 * `aNouveaux` : le nombre d'à-nouveaux du dossier, lus EN ENTIER, `'a_lire'` (la lecture n'est pas revenue : l'attente se
 * dit, jamais un refus — jourd-1#1) ou `null` (lus en partie). La base refuse tout réglage d'un dossier qui en porte
 * (`regler_plan_du_dossier`, refus 2) : un plan à changer se refuse donc AVANT le clic, aux mots de la base et avec son
 * remède (relecture du 01/01/2027, sql-plan#1) ; sans lecture entière, rien ne s'offre. `retraitOffert` : la carte offre
 * « Retirer les à-nouveaux » (ni ouverture figée par un exercice validé, ni retrait refusé par la caisse) ; sinon le remède
 * ne le nomme pas (jourd-1#2). Les autres raisons de ce refus (écritures au brouillon, soldes reportés…), que la carte ne lit
 * pas, restent à la base.
 */
export function etatDuPlanPropose(propositions: readonly PropositionDuRole[], choix: ChoixDuPlan, lu: PlanLu,
  horsDeLaLecture: readonly RoleHorsDeLaLecture[], aNouveaux: number | 'a_lire' | null, retraitOffert: boolean): EtatDuPlanPropose {
  const roles = propositions.filter((p) => p.etat === 'au_choix' && !(p.role in choix)).map((p) => p.role)
  if (roles.length > 0) return { etat: 'a_choisir', roles }
  const retenu = planRetenu(propositions, choix, lu)
  if (retenu.refus !== null) return { etat: 'refus', refus: retenu.refus }
  const changements = changementsDuPlan(retenu.comptes, lu)
  if (changements.length === 0) return { etat: 'a_jour' }
  const regles = horsDeLaLecture.filter((r) => r.regle)
  if (regles.length > 0) return { etat: 'refus', refus: refusDesRolesHorsDeLaLecture(regles) }
  if (aNouveaux === 'a_lire') return { etat: 'lecture', phrase: LECTURE_DES_A_NOUVEAUX }
  if (aNouveaux === null) return { etat: 'refus', refus: REFUS_SANS_LES_A_NOUVEAUX_LUS }
  if (aNouveaux > 0) return { etat: 'refus', refus: refusDuPlanSousDesANouveaux(aNouveaux, retraitOffert) }
  return { etat: 'a_regler', comptes: retenu.comptes, changements }
}

export const LECTURE_DES_A_NOUVEAUX = 'Lecture des à-nouveaux du dossier…'

export const REFUS_SANS_LES_A_NOUVEAUX_LUS = 'Les à-nouveaux du dossier n’ont pas pu être lus en entier : le plan ne se règle pas '
  + 'd’ici tant qu’on ne sait pas s’il en porte (la base refuse le réglage d’un dossier qui en porte). Rechargez la page.'

/** Le refus d'un réglage sur un dossier qui porte déjà des à-nouveaux : les mots de la base, puis le remède — le retrait
 *  nommé seulement là où la carte l'offre (`retraitOffert`). */
export function refusDuPlanSousDesANouveaux(n: number, retraitOffert: boolean): string {
  return `Le plan comptable de ce dossier ne se change plus : il porte déjà ${accorder(n, 'à-nouveau', 'à-nouveaux')}, qui resteraient sur les `
    + `anciens comptes. ${retraitOffert ? 'Retirez d’abord les à-nouveaux (« Retirer les à-nouveaux », plus haut), ou gardez' : 'Gardez'} `
    + 'le plan du dossier pour chaque rôle (décochez les comptes proposés, gardez celui du plan là où la balance en offre plusieurs).'
}

/** Le refus d'un réglage qui remettrait au catalogue un rôle réglé hors de la lecture du plan : il les nomme tous. */
export function refusDesRolesHorsDeLaLecture(regles: readonly RoleHorsDeLaLecture[]): string {
  const noms = regles.map((r) => `« ${r.role} » (${r.compte})`).join(', ')
  return `Le plan du dossier règle ${regles.length > 1 ? 'les rôles' : 'le rôle'} ${noms}, que cette carte ne lit pas : régler le `
    + `plan d’ici ${regles.length > 1 ? 'les remettrait' : 'le remettrait'} au compte du catalogue. Gardez le plan du dossier pour chaque `
    + 'rôle (décochez les comptes proposés, gardez celui du plan là où la balance en offre plusieurs) : les à-nouveaux se rangent alors sur lui.'
}

const compteEtLibelle = ({ compte, libelle }: CompteTenu) => (libelle ? `${compte} « ${libelle} »` : compte)

/** La ligne d'un changement : « Banque : 512000 « Banque » → 512100 « Banque principale » ». */
export function texteDUnChangement(c: ChangementDuPlan): string {
  return `${nomDuRole(c.role)} : ${compteEtLibelle(c.avant)} → ${compteEtLibelle(c.apres)}`
}

/** La confirmation du clic, qui NOMME chaque compte qui change. */
export function confirmationDuReglage(changements: readonly ChangementDuPlan[]): string {
  return `Régler le plan comptable du dossier sur ${changements.length > 1 ? `ces ${changements.length} comptes` : 'ce compte'} ?\n`
    + changements.map((c) => `– ${texteDUnChangement(c)}`).join('\n')
    + '\nLe plan ne se change plus dès que le dossier porte une écriture ou un à-nouveau.'
}

/** Pourquoi un compte de la balance ne peut pas tenir le rôle sous la racine duquel il se trouve. */
export function texteDUnEcarte(e: EcarteDuRole): string {
  const compte = `${e.compteOrigine}${e.libelle ? ` ${e.libelle}` : ''}`
  return e.motif === 'hors_forme'
    ? `${compte} : plus de six chiffres significatifs, il ne peut pas tenir ce rôle ; la reprise l’ouvre sous son numéro, et l’application n’y écrira pas.`
    : `${compte} : c’est, à des zéros près, le compte d’une catégorie du dossier (${e.categorie}) ; un compte que l’application écrit ne se partage pas avec une catégorie.`
}

/**
 * Les banques de la balance, toutes ouvertes sur la banque du plan (lib/aNouveaux.ts, `compteRangeSurLePlan`) : la phrase
 * qui les dit, et, s'il y en a plusieurs, qui renvoie à la carte « Comptes bancaires » pour les autres comptes — l'écriture
 * qui éclate l'ouverture (MCB5g) en détache le solde au relevé du 31 décembre. Nulle sans banque à l'ouverture.
 */
export function phraseDesBanquesReunies(lignes: readonly LigneANouveau[], banque: string): string | null {
  const banques = lignes.filter((l) => l.compte === banque && l.compteOrigine !== null)
  if (banques.length === 0) return null
  const solde = banques.reduce((s, l) => s + (l.sens === 'debit' ? 1 : -1) * Math.round(l.montant * 100), 0) / 100
  const liste = banques.map((l) => `${l.compteOrigine}${l.libelle ? ` ${l.libelle}` : ''}`).join(', ')
  if (banques.length === 1) {
    return `La banque de la balance (${liste}) s’ouvre sur la banque du plan (${banque}).`
  }
  return `Les ${banques.length} comptes bancaires de la balance (${liste}) s’ouvrent réunis sur la banque du plan (${banque}), `
    + `pour un solde de ${formatMoney(solde)}. Les autres comptes bancaires du dossier se déclarent dans la carte « Comptes `
    + 'bancaires » : leur solde au relevé du 31 décembre se détache alors de la banque du plan.'
}
