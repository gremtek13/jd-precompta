import { cleFournisseur, dateLocaleDe } from './format'
import { libelleDUnePiece, type PieceLibellee } from './libellesDesVentes'
import { compteTvaDe, montantRetenu, tvaVentilee } from './montantRetenu'
import {
  ROLES_DU_DIRIGEANT, roleDuDirigeant, type LibellesDuPlan, type PlanComptable, type PrefixesDuPlan, type RoleDeTiers,
  type RoleDuDirigeant,
} from './planComptable'
import type { CibleComptable, LigneAGenerer } from './ecritures'
import { planDuMouvement, refusDesBanquesDesPaiements, type BanquesDuDossier } from './banqueDuMouvement'
import type { CompteNotesDeFrais, Dossier, LigneBancaire, ModeComptable, Piece } from './types'

// LA COMPTABILITÉ D'ENGAGEMENT (BIC, IS) — ligne 31 de la feuille de route, étape 1 (28/09/2026).
//
// Un dossier tenu en TRÉSORERIE (BNC, 2035) compte une pièce à la date de son PAIEMENT
// (lib/rattachement.ts) : sa charge passe au brouillon face à la banque, en une seule écriture. Un
// dossier tenu en ENGAGEMENT la compte à la date de sa FACTURE, qui crée une dette ou une créance ;
// le paiement la solde ensuite, à sa propre date. Deux écritures, et un compte de tiers entre elles :
//
//   facture d'achat, à sa date (journal AC)  : débit 6… charge, débit 445660 TVA, crédit 401000
//   facture d'un bien immobilisé (journal AC) : débit 2… immobilisation, débit 445620 TVA, crédit 404000
//   facture de vente, à sa date (journal VE) : crédit 7… produit, crédit 445710 TVA, débit 411000
//   note de frais, à sa date (journal AC)    : débit 6… charge, débit 445660 TVA, crédit 455, 108 ou 467
//   règlement, au mouvement (journal BQ)     : le compte de tiers contre 512000
//
// CHAQUE ÉCRITURE S'ÉQUILIBRE SEULE, et c'est ce qui distingue ce modèle : en trésorerie, un écart
// entre la pièce et le mouvement déséquilibre le groupe ; ici il reste sur le compte de tiers — ce
// que le fournisseur attend encore, ou ce qu'on lui a payé en trop.
//
// Décisions du cabinet (28/09/2026) : le modèle se choisit par dossier, et les dossiers existants
// restent en trésorerie ; un compte COLLECTIF par nature de tiers (401000, 411000), le détail par
// fournisseur ou par client vivant dans le compte AUXILIAIRE du FEC ; les ventes n'entrent que par
// leurs justificatifs, comme en trésorerie ; l'exercice reste l'année civile. Le modèle ne se change
// que tant que le brouillon d'écritures est vide — un déclencheur en base le refuse ensuite.

export interface ModeleComptable {
  mode: ModeComptable
  // Le compte d'une note de frais payée par le dirigeant, en engagement. En trésorerie il n'y a rien à
  // choisir : ce qu'il a payé de sa poche passe au compte de l'exploitant (`compteDuDirigeant`,
  // lib/virementPersonnel.ts ; `ligneContrepartieDirigeant`, lib/ecritures.ts). Un compte VALIDÉ PAR LE PLAN :
  // celui de l'un des trois rôles du dirigeant (`modeleDuDossier`).
  compteNotesDeFrais: CompteNotesDeFrais
  // LE PLAN COMPTABLE DU DOSSIER (ligne 43, étape PC3) : le compte de chacun de ses rôles, lu avec lui
  // (`plan_du_dossier`, lib/planComptable.ts). Il décide, comme le modèle, de ce qu'une écriture DOIT contenir :
  // toute écriture que l'application compose y prend la banque, la TVA, les tiers, le dirigeant… — jamais une
  // constante —, et tout contrôle qui recompose une écriture pour la juger le lit aussi. Obligatoire : un modèle sans
  // plan ne se construit pas, et une écriture composée sans lui partirait aux comptes par défaut, que la base refuserait
  // d'un dossier qui en règle d'autres.
  plan: PlanComptable
  // LE LIBELLÉ ET LE PRÉFIXE D'AUXILIAIRE de chaque rôle (conception, § 3.9), lus avec le plan (`planDeLaReponse`) : le
  // réglage du dossier, sinon le catalogue. Le préfixe nomme le compte auxiliaire d'un tiers au FEC (`auxiliaireDuTiers`) ;
  // le libellé nomme un compte de tiers que rien d'autre ne nomme (le lettrage, la balance des tiers). Obligatoires, comme
  // le plan : un auxiliaire composé sans eux reprendrait le préfixe par défaut dans un dossier qui en règle un autre.
  libelles: LibellesDuPlan
  prefixes: PrefixesDuPlan
}

/** Ce que la lecture du plan rend quand elle aboutit : ses comptes, ses libellés et ses préfixes. */
export interface PlanLu {
  plan: PlanComptable
  libelles: LibellesDuPlan
  prefixes: PrefixesDuPlan
}

/** Le modèle comptable d'un dossier, ou le refus qui l'empêche, dit en clair. */
export type ModeleDuDossier = { modele: ModeleComptable; refus: null } | { modele: null; refus: string }

// LE COMPTE DU DIRIGEANT EST VALIDÉ PAR LE PLAN (conception, § 3.6) : `compte_notes_de_frais` désigne le compte de l'un des
// rôles `associe`, `exploitant` ou `autres_debiteurs_crediteurs` du plan du dossier — dans les deux modèles, puisqu'un
// dossier en trésorerie le garde pour le jour où il passerait en engagement. Un compte qu'aucun ne porte n'est le compte
// d'aucun dirigeant : la note de frais s'y écrirait sur un compte que le plan ne tient pas. La base le borne encore aux
// trois défauts (`dossiers_compte_notes_de_frais_check`) ; l'étape PC4, qui rendra le plan réglable, la remplacera (Q4).
export function modeleDuDossier(
  dossier: Pick<Dossier, 'mode_comptable' | 'compte_notes_de_frais'>, { plan, libelles, prefixes }: PlanLu,
): ModeleDuDossier {
  if (roleDuDirigeant(plan, dossier.compte_notes_de_frais) === null) {
    return {
      modele: null,
      refus: `Le compte du dirigeant de ce dossier (${dossier.compte_notes_de_frais}) n’est le compte d’aucun des trois rôles `
        + `que son plan comptable lui ouvre (${ROLES_DU_DIRIGEANT.map((role) => plan[role]).join(', ')}).`,
    }
  }
  return {
    modele: { mode: dossier.mode_comptable, compteNotesDeFrais: dossier.compte_notes_de_frais, plan, libelles, prefixes },
    refus: null,
  }
}

export const LIBELLES_MODE: Readonly<Record<ModeComptable, string>> = {
  tresorerie: 'Comptabilité de trésorerie (recettes encaissées, dépenses payées)',
  engagement: 'Comptabilité d’engagement (créances et dettes)',
}

export const EXPLICATIONS_MODE: Readonly<Record<ModeComptable, string>> = {
  tresorerie:
    'Une pièce compte à la date de son paiement, sa date de facture à défaut : la règle des bénéfices non '
    + 'commerciaux et de la déclaration 2035. Une note de frais que l’exploitant a payée de sa poche s’écrit au '
    + '108 – Compte de l’exploitant, comme ses virements personnels.',
  engagement:
    'La facture crée une dette ou une créance à sa date, en 401 Fournisseurs ou en 411 Clients ; le paiement '
    + 'la solde, à sa propre date. La 2035 n’est pas produite pour ce dossier.',
}

// LES MOTS SONT CEUX DU CABINET (28/09/2026), repris tels quels et pas reformulés : c'est l'ENTREPRISE,
// depuis son compte bancaire, qui rembourse le dirigeant — jamais « la banque » ; le 108 retrace les
// apports et les prélèvements personnels de l'exploitant, qui peut reprendre de la trésorerie — rien
// n'y dit qu'« il n'est rien remboursé » ; et le 467 n'est jamais présenté comme un compte d'attente.
// Ils nomment la RACINE du rôle, vraie sous tout plan ; le compte que le choix écrit est celui du plan du dossier
// (`comptesDuDirigeant`).
const CHOIX_DU_DIRIGEANT: readonly { role: RoleDuDirigeant; libelle: string; explication: string }[] = [
  {
    role: 'associe',
    libelle: '455 – Compte courant d’associé (recommandé pour une société dont le dirigeant est associé)',
    explication:
      'Société (SARL, SAS, SELARL…) dont le dirigeant est associé. Exemple : 100 € de frais → débit du compte '
      + 'de charge concerné 100 €, crédit 455 100 €. Quand la société rembourse le dirigeant, depuis son compte '
      + 'bancaire : débit 455, crédit 512 Banque.',
  },
  {
    role: 'exploitant',
    libelle: '108 – Compte de l’exploitant (entreprise individuelle)',
    explication:
      'Le compte approprié lorsque l’exploitant règle personnellement une dépense professionnelle. '
      + 'L’exploitant peut ensuite reprendre de la trésorerie : le compte 108 retrace justement ses apports '
      + 'et ses prélèvements personnels.',
  },
  {
    role: 'autres_debiteurs_crediteurs',
    libelle: '467 – Divers comptes débiteurs et produits à recevoir',
    explication:
      'Pour une personne qui n’est pas associée, ou lorsqu’aucun compte plus spécifique ne convient.',
  },
]

/** Les trois comptes que le dirigeant peut prendre, ceux du PLAN du dossier, sous les mots du cabinet. */
export function comptesDuDirigeant(
  plan: PlanComptable,
): readonly { role: RoleDuDirigeant; compte: CompteNotesDeFrais; libelle: string; explication: string }[] {
  return CHOIX_DU_DIRIGEANT.map((choix) => ({ ...choix, compte: plan[choix.role] }))
}

// Les comptes de tiers de l'engagement, et les comptes du dirigeant — ceux du plan du dossier. En trésorerie, deux
// écritures portent le compte de l'exploitant : celle d'un virement personnel, qui n'a pas de pièce — aucun contrôle qui
// lit cette liste ne regarde une écriture sans pièce (lib/virementPersonnel.ts) —, et la contrepartie d'une NOTE DE
// FRAIS que le dirigeant a payée de sa poche (`ligneContrepartieDirigeant`, lib/ecritures.ts). Celle-là solde
// la charge de sa pièce exactement comme la ligne de tiers d'une facture d'engagement, et `ecrituresSansObjet`
// l'écarte pour la même raison. Seule une catégorie dont le compte serait l'un d'eux — un achat classé en
// prélèvement personnel au 108 — y porterait la CHARGE d'une pièce, que `ecrituresSansObjet` écarterait aussi :
// aucune n'existe en base (mesuré le 05/10/2026).
export function comptesDeTiers(plan: PlanComptable): ReadonlySet<string> {
  return new Set([
    plan.fournisseurs, plan.fournisseurs_immobilisations, plan.clients, plan.associe, plan.exploitant,
    plan.autres_debiteurs_crediteurs,
  ])
}

// Le compte de tiers d'une pièce : le compte des clients pour une vente, le compte du dossier pour une note de frais,
// celui des fournisseurs d'immobilisations pour la facture d'un bien IMMOBILISÉ — la dette envers le vendeur d'une
// immobilisation, que le bilan sépare des dettes fournisseurs —, celui des fournisseurs pour tout le reste : un achat, et
// une pièce « autre », qui passe en charge comme en trésorerie. Chacun pris dans le PLAN du dossier. Une note de frais
// immobilisée reste au compte du dirigeant : c'est lui qui a payé. Sans valeur par défaut pour `immobilisation` :
// l'oublier ferait solder au 401 la facture d'un bien écrite au 404.
export function compteDeTiers(
  piece: Pick<Piece, 'type_piece'>, compteNotesDeFrais: CompteNotesDeFrais, immobilisation: boolean, plan: PlanComptable,
): string {
  if (piece.type_piece === 'vente') return plan.clients
  if (piece.type_piece === 'note_frais') return compteNotesDeFrais
  return immobilisation ? plan.fournisseurs_immobilisations : plan.fournisseurs
}

type Sens = 'debit' | 'credit'
const inverse = (sens: Sens): Sens => (sens === 'debit' ? 'credit' : 'debit')

// Une ligne à son sens normal, ou au sens INVERSE pour un montant négatif (un avoir) — `montant` reste
// toujours positif, la règle de `lignesChargeProduitPourPiece`, sans laquelle le contrôle débit = crédit
// se fausserait en silence.
function ligne(base: Omit<LigneAGenerer, 'sens' | 'compte' | 'montant'>, sensNormal: Sens, compte: string, montant: number): LigneAGenerer {
  return { ...base, compte, sens: montant >= 0 ? sensNormal : inverse(sensNormal), montant: Math.abs(montant) }
}

// L'écriture de la FACTURE, datée de la facture — le repli sur la date de DÉPÔT n'existe que pour une
// pièce que rien ne date, comme en trésorerie. Le montant de la charge et de la TVA suit la règle de
// l'assujettissement (lib/montantRetenu.ts) ; le compte de tiers porte le TTC, c'est-à-dire ce qui est
// dû. Pour une pièce cohérente la somme est nulle ; sur une pièce dont la TVA ne recoupe pas le TTC,
// l'écriture ne s'équilibre pas, et le contrôle des écritures le dit plutôt que de le masquer.
export function lignesFactureEngagement(
  dossierId: string, piece: Piece, cible: CibleComptable, assujettiTva: boolean, compteNotesDeFrais: CompteNotesDeFrais,
  plan: PlanComptable,
): LigneAGenerer[] {
  const sensPiece: Sens = piece.type_piece === 'vente' ? 'credit' : 'debit'
  const base = {
    dossier_id: dossierId, piece_id: piece.id, statut: 'proposee' as const,
    date: piece.date_piece ?? dateLocaleDe(piece.created_at),
    libelle: libelleDUnePiece(piece),
  }
  const ttc = piece.montant_ttc!
  const tva = tvaVentilee(piece, assujettiTva)
  const lignes = [ligne(base, sensPiece, cible.compte, tva ? montantRetenu(piece, assujettiTva)! : ttc)]
  if (tva) lignes.push(ligne(base, sensPiece, compteTvaDe(piece, cible.immobilisation, plan), tva))
  lignes.push(ligne(base, inverse(sensPiece), compteDeTiers(piece, compteNotesDeFrais, cible.immobilisation, plan), ttc))
  // Une ligne nulle ne s'écrit pas : la base la refuse, et l'insertion d'un seul tenant de la génération emporterait
  // tout le lot avec elle.
  return lignes.filter((l) => l.montant !== 0)
}

// L'écriture d'un RÈGLEMENT, datée du mouvement bancaire et portant son identifiant sur ses deux
// lignes : c'est lui qui la range au journal de banque dans le FEC, et qui la retire quand le
// rapprochement est annulé. La banque se lit au SIGNE du mouvement — une entrée d'argent au débit, une
// sortie au crédit —, jamais au type de la pièce, pour la raison écrite dans contrepartieBanque.ts : un
// avoir remboursé va dans l'autre sens que la facture. Le montant est celui du mouvement, pas celui de
// la pièce : un frais bancaire ou un paiement partiel reste lisible sur le compte de tiers.
export function lignesReglementEngagement(
  dossierId: string, piece: Pick<Piece, 'id'> & PieceLibellee,
  mouvement: Pick<LigneBancaire, 'id' | 'date' | 'montant'>, compteNotesDeFrais: CompteNotesDeFrais, immobilisation: boolean,
  plan: PlanComptable,
): LigneAGenerer[] {
  if (!mouvement.montant) return []
  const base = {
    dossier_id: dossierId, piece_id: piece.id, statut: 'proposee' as const, date: mouvement.date,
    libelle: libelleDUnePiece(piece), ligne_bancaire_id: mouvement.id,
  }
  const sensBanque: Sens = mouvement.montant > 0 ? 'debit' : 'credit'
  const montant = Math.abs(mouvement.montant)
  return [
    { ...base, compte: compteDeTiers(piece, compteNotesDeFrais, immobilisation, plan), sens: inverse(sensBanque), montant },
    { ...base, compte: plan.banque, sens: sensBanque, montant },
  ]
}

// Tout ce qu'une pièce produit en engagement : sa facture, et un règlement par mouvement rapproché.
// C'est aussi ce que « Régénérer » réécrit en entier — les règlements se déduisent des mouvements, donc
// les reprendre ne perd rien, et c'est ce qui répare un règlement passé sur l'ancien compte de tiers
// d'une pièce dont le type a changé depuis.
//
// CHAQUE RÈGLEMENT S'ÉCRIT AU 512 DU COMPTE DE SON MOUVEMENT (MCB5, quatrième partie ; lib/banqueDuMouvement.ts) : sous le
// plan du mouvement, le plan lui-même au rôle — l'écriture d'hier. `banques` sans défaut ; une banque qui ne se sait pas
// retient la pièce entière (rien ne s'écrit), comme `lignesPourPiece`.
export function lignesEngagementPourPiece(
  dossierId: string, piece: Piece, cible: CibleComptable, assujettiTva: boolean,
  compteNotesDeFrais: CompteNotesDeFrais,
  mouvements: readonly (Pick<LigneBancaire, 'id' | 'date' | 'montant'> & { compte_bancaire_id?: string | null })[],
  plan: PlanComptable, banques: BanquesDuDossier,
): LigneAGenerer[] {
  if (refusDesBanquesDesPaiements(mouvements.map((m) => ({ ...m, origine: 'rapprochement' })), banques) !== null) return []
  const planDe = (m: (typeof mouvements)[number]) => {
    const p = planDuMouvement(plan, m, banques)
    return 'refus' in p ? plan : p.plan
  }
  return [
    ...lignesFactureEngagement(dossierId, piece, cible, assujettiTva, compteNotesDeFrais, plan),
    ...[...mouvements]
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
      .flatMap((m) => lignesReglementEngagement(dossierId, piece, m, compteNotesDeFrais, cible.immobilisation, planDe(m))),
  ]
}

export interface CompteAuxiliaire {
  num: string
  lib: string
}

// Le compte AUXILIAIRE d'une ligne de 401, de 404 ou de 411 dans le FEC (CompAuxNum, CompAuxLib). Le
// numéro vient de la CLÉ D'IDENTITÉ du tiers (`cleFournisseur`), jamais de son nom tel que l'OCR l'a lu :
// « Transmedical » et « Transmedical / et redevient » sont le même fournisseur, et deux comptes
// auxiliaires pour lui partageraient son solde en deux moitiés dont aucune ne dirait ce qu'on lui doit.
// Un tiers sans clé (« CARTE BANCAIRE », un nom illisible) va au compte « divers » plutôt que d'en
// recevoir un inventé. Le libellé proposé est le nom lu ; `genererFec` n'en garde qu'un par numéro.
// Le vendeur d'une immobilisation a son auxiliaire à lui (FI…), rattaché au 404 : le même numéro sous le
// 401 et sous le 404 ferait d'un seul compte auxiliaire deux dettes de natures différentes.
//
// LE PRÉFIXE EST CELUI DU PLAN DU DOSSIER (ligne 43, étape PC3 ; conception, § 2.4 et § 3.9) : le compte de chacun des trois
// rôles de tiers et le préfixe que son plan lui donne (`modele.prefixes`, F, FI et C au catalogue). Un compte qui n'est
// celui d'aucun d'eux — le compte du dirigeant, ou le 401000 dans un dossier qui tient ses fournisseurs au 401100 — n'a
// pas d'auxiliaire. Le libellé du compte « divers » reste celui d'aujourd'hui : il nomme la nature du tiers, pas le compte.
const DIVERS: Readonly<Record<RoleDeTiers, string>> = {
  fournisseurs: 'Fournisseurs divers',
  fournisseurs_immobilisations: 'Fournisseurs d’immobilisations divers',
  clients: 'Clients divers',
}
const ROLES_DE_TIERS = Object.keys(DIVERS) as readonly RoleDeTiers[]

/** Le rôle de tiers dont `compte` est le compte dans le plan, ou nul. */
export function roleDeTiersDuCompte(compte: string, plan: PlanComptable): RoleDeTiers | null {
  return ROLES_DE_TIERS.find((role) => plan[role] === compte) ?? null
}

export function auxiliaireDuTiers(
  piece: Pick<Piece, 'tiers'>, compte: string,
  // Sans valeur par défaut : le plan dit quel compte est celui d'un tiers, et le préfixe de son auxiliaire.
  modele: Pick<ModeleComptable, 'plan' | 'prefixes'>,
): CompteAuxiliaire | null {
  const role = roleDeTiersDuCompte(compte, modele.plan)
  if (role === null) return null
  const prefixe = modele.prefixes[role]
  const cle = cleFournisseur(piece.tiers)
  if (!cle) return { num: `${prefixe}DIVERS`, lib: DIVERS[role] }
  return { num: `${prefixe}${cle.toUpperCase()}`, lib: piece.tiers!.replace(/\s+/g, ' ').trim() }
}
