import { Fragment, useState, type ReactNode } from 'react'
import ChampNombre from '../../components/ChampNombre'
import { ENTIER_POSITIF, MONTANT_POSITIF, nombreAffichable, nombreEnSaisie, refusDesSaisies } from '../../lib/saisieDecimale'
import { EntetePanneau } from '../../components/PanneauDroit'
import { useFocusApresGeste } from '../../lib/focusApresGeste'
import { AssociationDansLaFiche } from '../../components/AssociationsAssuranceMaladie'
import {
  BOUTON_CATEGORIE_HABITUELLE, CATEGORIE_HABITUELLE_DEJA_CHOISIE, categorieHabituelleDite, type CategorieHabituelle,
} from '../../lib/categorieHabituelleAssuranceMaladie'
import type { AssuranceMaladieDeLaFiche } from '../../lib/associationsAssuranceMaladieVue'
import type { GroupeAAssocier } from '../../lib/rapprochementAssuranceMaladie'
import { IconAttention, IconChevron, IconCoche, IconPrecedent } from '../../components/icons'
import {
  candidatsCotisations, candidatsPieces, ecartEnJours, echeancesEnFace, libelleExploitable, sensCoherent, tiersConfirmeParBanque,
} from '../../lib/appariementBanque'
import { echeancesDuChoix, phraseDesEcheancesEcartees, piecesDuChoixOrdonnees } from '../../lib/choixALaMain'
import {
  estNoteDeLExploitant, horsDesNotesDeLExploitant, notesRembourseesPeutEtre, phraseDuRemboursementDUneNote,
} from '../../lib/noteDeFraisEnTresorerie'
import { natureDuCompte, refusAffectation, sensInhabituel } from '../../lib/affectationBanque'
import {
  justificatifPossible, motifPropose, mouvementsCouverts, normaliserPourRegle, refusMotif, regleApplicable, sensDuMouvement,
} from '../../lib/reglesAffectation'
import { mouvementRapprocheSansObjet, pastillesDePaiement, piecesPayeesPar } from '../../lib/controles'
import { LIBELLES_COMPTES } from '../../lib/comptes'
import { ouvrirJustificatif } from '../../lib/depot'
import { fichierAMontrer } from '../../lib/fichiersPiece'
import {
  capitalDeLEcheance, decoupageDuMouvement, decoupagePourEcheance, echeanceProposee, echeancesOccupees, empruntPlausible,
  estDeblocage, MARGE_PRELEVEMENT_JOURS, montantAttendu, refusDecoupage, refusEcheanceEmprunt,
  type DecoupageEcheance, type EmpruntPlausible,
} from '../../lib/echeanceEmprunt'
import { genererEcheancier, type Emprunt } from '../../lib/emprunts'
import { formatDate, formatMoney } from '../../lib/format'
import type { GesteDuPaiementDeLaDetteReprise } from '../../lib/paiementDeLaDetteReprise'
import { accorder } from '../../lib/pluriel'
import { DATE_DE_VALEUR_PREVUE } from '../../lib/dateDeValeur'
import { MODE_DE_REGLEMENT_PREVU, modeDeLaFiche, type ModeDUnMouvement } from '../../lib/modeDeReglement'
import ModeDeReglementDuMouvement from '../../components/ModeDeReglementDuMouvement'
import { euros, type CaisseDeLaFiche } from '../../lib/caisseEcran'
import { JOURS_DU_VIREMENT_INTERNE as JOURS_EN_FACE, type CompteDeLaFiche } from '../../lib/virementsInternes'
import { libelleDitUnVersementDEspeces } from '../../lib/controlesDeLaCaisse'
import type { PlanComptable } from '../../lib/planComptable'
import type { PaiementsDesPieces } from '../../lib/rattachement'
import { horsTaxeEtTva, libelleTaux, TAUX_TVA_RELEVE, tauxApplicable, tauxRequis } from '../../lib/tvaDuReleve'
import { nomDeLaPiece, refusSecondPaiement, reglementsGroupesIncoherents, type PartReglement } from '../../lib/reglementGroupe'
import { partsPersonnellesPourLesMoteurs } from '../../lib/partsPersonnellesDesMoteurs'
import {
  effetDuPaiementAjoute, phrasesDeLEffet, piecesDuRejet, rejetPropose, signauxDuRejet, type ContexteDeLa2035,
} from '../../lib/rejetDuPaiement'
import { AVIS_DE_LA_PART_QUI_GARDE_LE_TTC, alignementRetenuParLaPart, paiementNet } from '../../lib/alignementBanque'
import type {
  Categorie, CotisationDeclaree, DeclarationTva, LigneBancaire, ModeComptable, Piece, RegleAffectationBancaire, ReglementGroupe,
  VentilationBancaire,
} from '../../lib/types'
import { ecritureDeLaCotisation, refusRapprochementCotisation } from '../../lib/cotisationRapprochee'
import {
  comptesDeBilanProposes, libelleDuCompteDeBilan, lireCompteSaisi, refusCompteDeBilanAuPlan, refusMouvementCompteDeBilan,
} from '../../lib/compteDeBilan'
import { avisDuCompteHorsDuPlan } from '../../lib/compteAuPlanGeneral'
import { montantSaisi, ventilationsIncoherentes, type PartSaisie } from '../../lib/ventilationBanque'
import { dePeriode, libellePeriode } from '../../lib/declarationTva'
import {
  aPayerDe, declarationsDuMontant, declarationsPourLeMouvement, phraseDuPaiement, phraseDuRemboursement, refusPaiementTva,
  type SuiviDeDeclaration,
} from '../../lib/liquidationTva'
import FormulaireReglementGroupe from './FormulaireReglementGroupe'
import FormulaireVentilation from './FormulaireVentilation'
import { FilDuMouvement, PropositionsDuClient, RapprochementProposeVue } from './EnvoisDuClient'
import type { AccesDuReleve, ContexteDeLaProposition, EnvoisDuClient } from '../../lib/banqueCabinet'
import { exemplaireDUneSource } from '../../lib/facturesSources'
import { GESTE_NE_PAS_COMPTABILISER } from '../../lib/motsDuGesteIgnorer'
import type { ExemplairesDesSources } from '../../lib/lotsDeLaJumelleInversee'
import {
  carteDeVente, PASTILLE_CLASSE, pastilleDeVente, rapprochementProposeParLEncaissement, TITRE_CLASSER, TITRE_CLASSER_DEBIT, TITRE_CONTRE_PASSER, TITRE_ENREGISTRER,
  JOURS_DES_ENCAISSEMENTS_RECENTS, TITRE_PROPOSES, TITRE_RATTACHER, TITRE_RATTACHER_CONTRE_PASSATION, TITRE_RETIRER,
  type CandidatsDeLaVente, type ComplementDuCredit, type ComplementDuDebit, type GestesDuCredit, type GestesDuDebit, type MouvementsHorsDesLots,
  type VenteDuMouvement,
} from '../../lib/mouvementsDesVentes'

// Le rapprochement d'un mouvement bancaire, dans le panneau de droite — étape 2 de l'interface
// d'ordinateur, comme la fiche d'une pièce (voir FichePiece). Il remplace la fenêtre qui assombrissait
// tout l'écran : le relevé reste visible et cliquable à côté, et on arbitre un mouvement en gardant
// ses voisins sous les yeux.
//
// Trois choix, tirés de la maquette validée par le cabinet :
// - la pièce proposée se JUSTIFIE. Les signaux que le rapprochement mesure — montant, écart de date,
//   fournisseur retrouvé dans le libellé — sont dits, et ce qui ne concorde pas l'est aussi : trois
//   coches alignées sous une pièce que le rapprochement certain refuserait feraient d'une
//   ressemblance une preuve (voir lib/appariementBanque.ts, « trois signaux, tous obligatoires ») ;
// - quand plusieurs pièces conviennent AUSSI BIEN, aucune n'est « proposée » : elles sont toutes
//   montrées, chacune avec son justificatif. C'est le cas que « Tout rapprocher automatiquement »
//   refuse de trancher, et mettre la première en avant le trancherait à sa place, par l'ordre de tri ;
// - après une action, le mouvement RESTE affiché, dans son nouvel état (« Rapproché avec… ») : on voit
//   ce qu'on vient de faire, l'annulation est à portée de main, et « Suivant » mène au mouvement qui a
//   pris sa place dans la liste (voir BanqueTab).
//
// ET UN MOUVEMENT QUI N'AURA JAMAIS DE FACTURE S'AFFECTE À UNE CATÉGORIE (ligne 26.6,
// lib/affectationBanque.ts) : les frais bancaires, les encaissements de l'Assurance maladie. Il est
// alors écrit au brouillon, compté dans la 2035 à sa date, et porté au FEC avec le relevé pour pièce.
// Comme le choix d'une pièce, l'affectation ne part qu'au clic sur « Affecter », jamais au changement
// de la liste — et ce que la base refuserait est dit avant le clic.
//
// ET L'AFFECTATION PEUT SE RETENIR EN RÈGLE (lib/reglesAffectation.ts) : « proposer aussi les autres
// paiements dont le libellé contient… ». La règle ne s'applique jamais seule ; les mouvements qu'elle
// désigne sont PROPOSÉS dans la carte « Affectations proposées » de Banque, et c'est un second clic,
// liste sous les yeux, qui les écrit. Une règle qui reconnaît ce mouvement présélectionne sa catégorie,
// et le dit.
//
// ET UN VIREMENT PERSONNEL S'ÉCRIT (lib/virementPersonnel.ts) : sur le compte du dirigeant, face à la
// banque. La fiche le dit avant le clic et sur le mouvement classé ; elle ne dit pas si l'écriture d'un
// virement classé AVANT qu'il s'écrive manque — elle ne lit pas le brouillon —, et renvoie à l'onglet
// Virements, qui le lit, le montre et l'écrit.
//
// ET UNE ÉCHÉANCE D'EMPRUNT SE DÉCOUPE (lib/echeanceEmprunt.ts) : le capital au 164, les intérêts au
// 661, l'assurance au 616 — un déblocage, lui, au crédit du 164. Le découpage est PROPOSÉ depuis
// l'échéancier et VALIDÉ par le cabinet, qui a le tableau de la banque sous les yeux : les champs sont
// modifiables, le capital se recalcule, et rien ne s'écrit avant le clic. Un mouvement qui ressemble à
// une échéance (`empruntPlausible`) la voit proposée en tête, formulaire déplié ; les autres gardent le
// geste à portée, replié, sous « Sans justificatif ».
//
// ET UN MOUVEMENT SE VENTILE SUR PLUSIEURS COMPTES (lib/ventilationBanque.ts) : deux dépenses dans un même
// paiement, une part personnelle — l'abonnement pris en charge en partie —, une remise de carte créditée
// nette de sa commission. Une part par compte, leur somme est le mouvement, et rien ne s'écrit avant le
// clic. Un mouvement ventilé montre ses parts, se modifie ou s'annule — par la base, qui retire les parts
// et l'écriture avec la ventilation.
//
// ET UN VIREMENT RÈGLE PLUSIEURS PIÈCES (ligne 26, lib/reglementGroupe.ts) : trois factures soldées par un
// seul virement, deux factures payées par un client, un avoir déduit d'un paiement. Une part par pièce,
// saisie positive, et leur somme est le mouvement ; chaque part est un paiement de sa pièce, que la 2035,
// la TVA et les écritures lisent comme un rapprochement simple. Rien ne s'écrit avant le clic, et un
// règlement se modifie ou s'annule par la base, qui retire les parts et les écritures du mouvement.
//
// ET UNE ÉCHÉANCE DE COTISATION RAPPROCHÉE S'ÉCRIT (ligne 26.6, lib/cotisationRapprochee.ts) : la cotisation
// au 646000 et, en trésorerie, sa CSG-CRDS au 108000, face à la banque. Ce que la base refuserait est dit
// avant le clic, et un rapprochement posé qui ne peut pas s'écrire le dit sur le mouvement. La fiche dit
// comment l'échéance s'écrit ; elle ne dit pas si l'écriture d'un rapprochement posé AVANT qu'il s'écrive
// manque — elle ne lit pas le brouillon —, et renvoie à l'onglet Cotisations, qui le lit, le montre et
// l'écrit.
//
// ET UN MOUVEMENT QUI N'EST NI UNE CHARGE NI UNE RECETTE S'ÉCRIT SUR UN COMPTE DE BILAN (ligne 26.7,
// lib/compteDeBilan.ts) : un virement vers un autre compte du professionnel au 580000, un dépôt de garantie versé
// ou rendu au 275000, ou un compte de bilan au choix. Ce que la base refuserait — le compte du relevé, celui du
// dirigeant, un compte qui a son propre chemin dans l'application — est dit avant le clic, avec le chemin qui
// convient. Rien ne s'écrit avant le clic, et un mouvement écrit se change de compte ou se remet à traiter par la
// base, qui retire le compte AVEC son écriture.
//
// ET LE PRÉLÈVEMENT DE LA TVA SE RAPPROCHE DE SA DÉCLARATION (ligne 26.8, lib/liquidationTva.ts) : il solde la TVA à
// décaisser (445510) face à la banque, et le virement du Trésor qui rembourse un crédit solde le 445830. La déclaration
// dont il règle EXACTEMENT le reste est proposée — plusieurs, aucune n'est mise en avant —, les autres se choisissent ;
// ce que la base refuserait est dit avant le clic. Un mouvement rapproché d'une déclaration montre ce qu'elle a reçu,
// se rapproche d'une autre ou s'annule par la base, qui retire l'écriture AVEC le lien.

export interface NavigationMouvement {
  position: string
  precedent: (() => void) | null
  suivant: (() => void) | null
}

export interface RecurrenceMouvement {
  action: 'ignorer' | 'virement_personnel'
  occurrences: number
}

interface FicheMouvementProps {
  ligne: LigneBancaire
  // Le plan comptable du dossier (lib/planComptable.ts) : l'écriture d'une échéance de cotisation se compose à ses
  // comptes, et les comptes que la fiche nomme sont ceux de ses rôles.
  plan: PlanComptable
  // L'exercice validé qui fige ce mouvement, dit avec les mots de la base (lib/validationExercice.ts, `dateFigee`) —
  // nul quand rien ne le fige. Figé, il ne se rapproche, ne se classe et ne se modifie plus (`garder_mouvement_valide`) :
  // la fiche le dit, ne propose plus aucun geste, et tait ce qui réclamerait un geste impossible.
  figeePar: string | null
  // CE QUE SES VENTES FACTURÉES DISENT DE CE MOUVEMENT (ligne 28.65, chantier EC-Q3, étape VF5a1 ; lib/mouvementsDesVentes.ts,
  // calculé par l'onglet) : « libre », la fiche d'hier ; « porte » — classé par ses encaissements de factures, ou réservé à
  // eux —, une carte dit ce qui le porte et pourquoi rien d'autre ne s'offre (la garde G2 refuserait tout autre classement) ;
  // « retenu » — les ventes facturées d'un dossier basculé ne sont pas lues en entier, ou il est classé sans qu'on les lise —,
  // une note. Dans ces deux cas, AUCUNE section de classement ni aucun geste d'hier sur le mouvement. Le fil et les pièces
  // proposées par le client restent, sans « Associer ».
  venteDuMouvement: VenteDuMouvement
  // LES GESTES DU CABINET SUR UN CRÉDIT D'UN DOSSIER BASCULÉ (étape VF5c ; lib/mouvementsDesVentes.ts, `gestesDuCredit`,
  // calculé par l'onglet) : classer un mouvement réservé par ses encaissements, retirer ce classement, rattacher un
  // encaissement enregistré sans mouvement, ouvrir la fenêtre des encaissements d'une facture sur ce crédit. Chaque refus
  // de la base y est dit avant le clic ; « aucun » sur des ventes facturées qui ne sont pas lues en entier. L'onglet
  // confirme, écrit sous son verrou et relit (`sousVerrou`).
  gestesDeVente: GestesDuCredit
  onClasserParEncaissements: () => void
  onRetirerClassementParEncaissements: () => void
  onRattacherEncaissement: (encaissementId: string) => void
  onEnregistrerEncaissement: (factureId: string) => void
  // ET SUR UN DÉBIT (étape VF5d ; `gestesDuDebit`, calculé par l'onglet) : classer un débit réservé par ses
  // contre-passations, retirer ce classement, rattacher une contre-passation enregistrée sans mouvement — par les trois
  // gestes ci-dessus —, ou ouvrir la fenêtre des encaissements sur la contre-passation d'un encaissement — déclaré, ou,
  // depuis l'étape VF5d2, jamais déclaré —, ce débit imposé. « aucun » sur un crédit, comme `gestesDeVente` sur un débit.
  gestesDuDebit: GestesDuDebit
  onContrePasserEncaissement: (encaissementId: string) => void
  // Toutes les pièces chargées, à valider comprises : le choix à la main les offre toutes.
  pieces: Piece[]
  // Les seules qu'on PROPOSE : une proposition ne porte que sur une pièce relue par le cabinet —
  // rapprocher sur de l'OCR non validé écrirait une écriture sur un montant que personne n'a confirmé.
  piecesValidees: Piece[]
  cotisations: CotisationDeclaree[]
  // Les catégories du dossier, pour affecter un mouvement sans justificatif. Seules celles d'un compte
  // de charge ou de produit sont proposées : l'affectation écrit ce compte face à la banque.
  categories: Categorie[]
  // Les règles d'affectation du dossier, et le relevé entier : de quoi présélectionner la catégorie
  // qu'une règle propose, proposer un motif (la famille d'une référence se cherche dans tout le relevé)
  // et compter les mouvements qu'une règle nouvelle désignerait. `reglesIncompletes` : la liste n'a pas
  // pu être lue en entier — on ne retient alors aucune règle, faute de savoir laquelle on remplacerait.
  regles: RegleAffectationBancaire[]
  reglesIncompletes: string | null
  lignes: LigneBancaire[]
  // Les mouvements qu'aucun lot ne prend — classés par leurs encaissements de factures ou réservés à eux (étape VF5a2,
  // lib/mouvementsDesVentes.ts) : une règle nouvelle ne les proposera pas, et le compte de ceux qu'elle désignerait les tait.
  horsDesLots: MouvementsHorsDesLots
  // Les candidats de ses ventes facturées (étape VF5e, `candidatsDeLaVente`, calculés par l'onglet) : un crédit qu'une
  // facture ou un encaissement attend, un débit qu'une contre-passation attend, a peut-être son justificatif — la fiche le
  // dit avant une affectation (`justificatifPossible`). `AUCUN_CANDIDAT` sur un dossier qui n'a pas basculé.
  candidatsDeLaVente: CandidatsDeLaVente
  // LES EXEMPLAIRES DES FACTURES SOURCES (étape VF6d ; lib/lotsDeLaJumelleInversee.ts, calculés par l'onglet) : la base refuse
  // qu'un tel exemplaire soit rapproché ou réglé par une part d'un virement groupé (G4). Il n'est ni proposé, ni offert au
  // choix à la main, ni au règlement groupé, ni pris pour le justificatif d'un mouvement ; une pièce que le client a
  // proposée et qui en est un se dit sous les mots de la garde, sans « Associer ». `AUCUN_EXEMPLAIRE_DE_SOURCE` sur un
  // dossier qui n'a pas basculé.
  exemplairesDesSources: ExemplairesDesSources
  // Sur un dossier assujetti, une recette sans facture porte son taux de TVA, que le relevé ne dit pas :
  // la fiche le demande (voir lib/tvaDuReleve.ts).
  assujettiTva: boolean
  // Le compte sur lequel un mouvement personnel s'écrit — celui de l'exploitant en trésorerie, celui du
  // dirigeant en engagement (`compteDuDirigeant`).
  compteDirigeant: string
  // Le mode comptable du dossier : une échéance rapprochée s'écrit, et sa CSG-CRDS passe au 108000 en
  // trésorerie — elle peut alors empêcher l'écriture (lib/cotisationRapprochee.ts).
  modeComptable: ModeComptable
  piecesRapprochees: ReadonlySet<string>
  // En trésorerie, les pièces qui portent elles-mêmes une écriture d'un exercice validé — vide en engagement (voir
  // BanqueTab, `piecesHorsRapprochement`). Elles ne se proposent, ne se choisissent ni ne se règlent plus : leur écriture
  // s'équilibre sans paiement, et un rapprochement la redaterait. Une telle pièce du même montant est NOMMÉE, avec le
  // geste qui convient au remboursement d'une note de frais.
  piecesFigees: ReadonlySet<string>
  // Les pièces qui justifient un bien du registre (`LecturePiecesFigees.piecesDesBiens`), nulles quand les biens ne sont pas lus
  // en entier : la 2035 compte leur dotation, jamais leur paiement — ce qu'un rejet ou une reprise y change ne se chiffre pas.
  piecesDesBiens: ReadonlySet<string> | null
  cotisationsRapprochees: ReadonlySet<string>
  // L'ÉCHÉANCE QUI CHANGERAIT D'EXERCICE DE COMPTE (COTISR-Q1 (B), suite du 02/12/2026) : la phrase de l'onglet Cotisations
  // (`avisDuChangementDExercice`, lib/gestesDesEcheances.ts), calculée par l'onglet sur les exercices validés et un relevé et des
  // échéances lus EN ENTIER — nulle sinon, et rien ne s'affirme. Dite à côté de l'échéance proposée ou choisie avant « Associer »,
  // et sous l'échéance rapprochée avant « Annuler le rapprochement » ; elle ne refuse rien, et se tait sur un mouvement figé.
  changementDExercice: ((c: CotisationDeclaree) => string | null) | null
  recurrence: RecurrenceMouvement | null
  navigation: NavigationMouvement
  // Une écriture est en cours sur ce relevé — sur ce mouvement ou par un rapprochement en lot. Les
  // actions attendent qu'elle finisse : deux écritures qui se croisent sur le même mouvement
  // laisseraient une contrepartie banque sans rapprochement en face (voir BanqueTab).
  occupe: boolean
  onFermer: () => void
  onRapprocher: (pieceId: string) => void
  onRapprocherCotisation: (cotisationId: string) => void
  onVirementPersonnel: () => void
  onIgnorer: () => void
  onToujoursIgnorer: () => void
  onRemettreATraiter: () => void
  // `motifRegle` : le motif à retenir en règle d'affectation, ou null pour n'affecter que ce mouvement.
  // `taux` : celui d'une recette d'un dossier assujetti, nul ailleurs — la règle retenue le garde aussi.
  onAffecter: (categorieId: string, motifRegle: string | null, taux: number | null) => void
  onRetirerAffectation: () => void
  // Les emprunts du dossier, pour rapprocher une échéance ou un déblocage. `empruntsIncomplets` : la
  // liste n'a pas pu être lue en entier — un emprunt peut manquer au choix, et la fiche le dit.
  emprunts: Emprunt[]
  empruntsIncomplets: string | null
  onRapprocherEmprunt: (empruntId: string, decoupage: DecoupageEcheance) => void
  onRetirerEmprunt: () => void
  // Les parts de CE mouvement s'il est ventilé, et le drapeau de leur lecture : lues en partie, les parts
  // montrées peuvent être incomplètes, et la modification est suspendue — elle repartirait des seules
  // parts lues.
  ventilations: VentilationBancaire[]
  ventilationsIncompletes: string | null
  onVentiler: (parts: PartSaisie[]) => void
  onRetirerVentilation: () => void
  // Les parts de CE mouvement s'il règle plusieurs pièces, et les paiements de toutes les pièces — de quoi
  // dire ce qu'il reste à régler de chacune. `reglementsIncomplets` : les parts des règlements groupés n'ont
  // pas pu être lues en entier — une pièce déjà payée paraîtrait à régler, et les pièces d'un règlement
  // annulé ne retourneraient pas toutes à leur date de facture : régler, modifier et annuler sont suspendus.
  reglements: ReglementGroupe[]
  reglementsIncomplets: string | null
  paiements: PaiementsDesPieces
  onReglerEnGroupe: (parts: PartReglement[]) => void
  onRetirerReglementGroupe: () => void
  // Pièce → ce qu'il reste à payer sur elle, et pièce → ce qu'elle a été payée de trop : jugés sur le TOTAL de
  // ses paiements, calculés une fois par l'onglet pour que la liste et la fiche disent la même chose.
  restesAPayer: ReadonlyMap<string, number>
  payeesEnTrop: ReadonlyMap<string, number>
  // Pièce → ce qu'il reste à régler d'une pièce payée en partie, DANS LES DEUX MODÈLES (`restesAReglerDesPieces`) :
  // ce qu'un second paiement peut encore régler. Vide sur une lecture partielle du relevé ou des parts.
  restesARegler: ReadonlyMap<string, number>
  // LES PAIEMENTS DE PIÈCES PAR LA CAISSE PAS LUS EN ENTIER (ligne 26.6, étape C9b) : le motif, ou rien. Une pièce payée en espèces
  // y paraîtrait à payer, et « Associer » la paierait une seconde fois par la banque : aucune pièce ne s'associe d'ici, ni ne se
  // règle en groupe, et la fiche le dit — comme les lots, que la même lecture suspend. Rien le drapeau baissé (aucun paiement).
  paiementsDeLaCaisseIncomplets: string | null
  // Écrire ce mouvement sur un compte de bilan, ou le remettre à traiter — par la base, qui écrit et retire le compte
  // AVEC son écriture (`ecrire_mouvement_compte_bilan`, `retirer_mouvement_compte_bilan`).
  // LA CAISSE (ligne 26.6, étape C4 ; lib/caisseEcran.ts, calculée par l'onglet) : le solde de la caisse ce jour-là, avec et sans ce
  // mouvement, et ce que la base refuserait — un versement qui la rendrait négative, un retrait d'espèces déjà dépensées —,
  // dits AVANT le clic ; ou « pas lue » (rien ne se classe sur elle) ; ou « absente » (la caisse n'est pas en base : la fiche est
  // celle d'hier, au caractère près).
  caisse: CaisseDeLaFiche
  onEcrireCompteBilan: (compte: string) => void
  onRetirerCompteBilan: () => void
  // LE PAIEMENT DE LA DETTE REPRISE (BIENREPRIS-Q1 (C), lib/paiementDeLaDetteReprise.ts, calculé par l'onglet) : nul pour un mouvement
  // qui ne paie pas la facture d'un bien acquis avant l'ouverture, et tant que `PAIEMENT_DE_LA_DETTE_REPRISE_PREVU` est baissé — la
  // fiche d'hier, au caractère près.
  paiementDeLaDetteReprise: GesteDuPaiementDeLaDetteReprise | null
  onEcrirePaiementDeLaDetteReprise: () => void
  // PLUSIEURS COMPTES BANCAIRES (lot MCB3 ; lib/virementsInternes.ts, calculé par l'onglet) : le compte de ce mouvement, dit
  // quand le dossier en tient deux ou plus, et les mouvements d'un autre compte qui en font peut-être un virement entre comptes
  // — le proposé en tête quand chacun est le seul de l'autre. `absent` (le drapeau baissé, ou un seul compte) : la fiche d'hier.
  // Confirmer écrit chaque mouvement libre de la paire au compte des virements internes, par la base.
  compteBancaire: CompteDeLaFiche
  // La banque de ce mouvement qui ne se sait pas (lib/banqueDuMouvement.ts) : des comptes en cours de lecture, illisibles, ou
  // qui ne rendent pas son compte — créé ailleurs depuis la dernière lecture (relecture adverse du 27/11/2026). Dit AVANT le
  // clic ; l'onglet refuse alors tout geste qui écrirait sa jambe de banque ou la contrepartie d'une pièce. Nul : elle se sait.
  refusDeLaBanque: string | null
  onConfirmerVirementInterne: (autreId: string) => void
  // Les déclarations de TVA du dossier, chacune avec ce que le relevé lui a déjà payé ou remboursé (`suiviDesDeclarations`,
  // calculé une fois par l'onglet) : de quoi rapprocher un prélèvement de la déclaration qu'il paie, ou le virement du
  // Trésor du crédit qu'il rembourse. `declarationsTvaIncompletes` : la liste n'a pas pu être lue en entier — une
  // déclaration peut manquer au choix. `releveIncomplet` : le relevé non plus — ce qu'une déclaration a déjà reçu n'est
  // pas connu, donc aucune n'est PROPOSÉE (un paiement non lu ferait passer une déclaration payée pour une déclaration
  // qui attend exactement ce montant), et ce qui reste à payer ne se dit pas.
  suivisTva: SuiviDeDeclaration<DeclarationTva, LigneBancaire>[]
  declarationsTvaIncompletes: string | null
  releveIncomplet: string | null
  // Rapprocher ce mouvement d'une déclaration — ou d'une autre : la base remplace le lien et l'écriture
  // (`rapprocher_declaration_tva`) —, ou l'en retirer, par la base qui retire l'écriture AVEC le lien.
  onRapprocherDeclarationTva: (declarationId: string) => void
  onRetirerDeclarationTva: () => void
  // « MA BANQUE », CÔTÉ CABINET (espace client, étape P9b ; lib/banqueCabinet.ts) : ce que le client a envoyé pour le
  // relevé — les pièces proposées et le fil, lus ENSEMBLE et en entier, ou rien n'en est dit —, les accès du dossier qui
  // reconnaissent son compte, et la lecture des pièces (une pièce proposée absente d'une liste partielle n'est pas une
  // pièce supprimée). La pièce proposée s'associe par `onRapprocher`, le chemin du choix à la main ; la question part par
  // `onDemanderAuClient`, qui rend vrai une fois écrite et relue.
  dossierId: string
  envoisDuClient: EnvoisDuClient
  accesDuReleve: AccesDuReleve
  piecesIncompletes: string | null
  onDemanderAuClient: (texte: string) => Promise<boolean>
  // P9b2 : écarter la pièce que le client a proposée (`retirer_proposition`), supprimer un message du fil — par le numéro.
  onEcarterProposition: (propositionId: string) => void
  onSupprimerMessage: (messageId: string) => void
  // LES PAIEMENTS DE L'ASSURANCE MALADIE (NOE5b ; components/AssociationsAssuranceMaladie.tsx) : ce que ce mouvement est pour
  // eux — associé, proposé, à égalité, hors de l'association — et les deux gestes de l'onglet, sous son verrou. Rien tant que
  // `ASSOCIATIONS_ASSURANCE_MALADIE_PREVUES` est baissé. L'association ne remplace aucun classement : les sections qui
  // suivent restent offertes à un crédit associé.
  assuranceMaladie: {
    fiche: AssuranceMaladieDeLaFiche
    // NOE5B-Q1 (B) : la catégorie la plus fréquente des autres crédits associés (lib/categorieHabituelleAssuranceMaladie.ts),
    // ou rien. La choisir remplit la liste des catégories ; seul « Affecter » écrit.
    categorieHabituelle: CategorieHabituelle | null
    occupe: boolean
    erreur: string | null
    onAssocier: (groupe: GroupeAAssocier) => void
    onDefaire: (mouvementId: string) => void
  }
  // LE MODE DE RÈGLEMENT DE CE MOUVEMENT (EXP58-Q1 ; lib/modeDeReglement.ts, components/ModeDeReglementDuMouvement.tsx) : le
  // mode posé, celui que le libellé propose, et le geste qui le pose, le corrige ou le retire — l'onglet l'écrit par sa
  // fonction seule, sous le verrou des écritures du relevé (`occupe`), et dit ici le refus de la base. Rien tant que
  // `MODE_DE_REGLEMENT_PREVU` est baissé, ni sur un dossier en engagement.
  modeDeReglement: {
    erreur: string | null
    onPoser: (mode: ModeDUnMouvement | null) => void
  }
}

interface Signal { ok: boolean; texte: string }

function joursDEcart(jours: number, avec: string): string {
  if (jours === 0) return `Même date que ${avec}`
  return `${jours} jour${jours > 1 ? 's' : ''} d’écart avec ${avec}`
}

// LE SENS CONTRAIRE, DIT : une pièce d'achat face à un crédit, une pièce de vente face à un débit. Associée, elle sort le
// mouvement de ce qu'il est — un crédit rapproché d'un achat n'est plus une recette de la 2035. Aucune n'est plus
// PROPOSÉE (`candidatsPieces` exige le sens) ; choisie à la main, elle se dit sans se refuser : l'opérateur sait peut-être
// ce que la pièce ne dit pas.
function sensContraireDit(piece: Piece, ligne: LigneBancaire): string | null {
  if (sensCoherent(piece, ligne)) return null
  return ligne.montant > 0
    ? 'Sens contraire : la pièce attend un paiement, le relevé montre un crédit'
    : 'Sens contraire : la pièce attend un encaissement, le relevé montre un débit'
}

// Les signaux d'une pièce candidate. Le montant concorde par construction — `candidatsPieces` ne rend
// que celles-là, au centime près —, le sens aussi (il les exige) ; le fournisseur, non, et c'est lui qui
// sépare une concordance d'une coïncidence. Le sens se redit pourtant ici, en seconde ceinture : une
// candidate de sens contraire, si un chemin en laissait passer une, ne s'alignerait pas sous trois coches.
function signauxPiece(piece: Piece, ligne: LigneBancaire): Signal[] {
  const signaux: Signal[] = [{ ok: true, texte: 'Même montant, au centime près' }]
  if (piece.date_piece) {
    signaux.push({ ok: true, texte: joursDEcart(ecartEnJours(piece.date_piece, ligne.date), 'la pièce') })
  }
  if (!piece.tiers?.trim()) {
    signaux.push({ ok: false, texte: 'Aucun fournisseur lu sur la pièce' })
  } else if (tiersConfirmeParBanque(piece.tiers, libelleExploitable(ligne))) {
    signaux.push({ ok: true, texte: 'Fournisseur retrouvé dans le libellé bancaire' })
  } else {
    signaux.push({ ok: false, texte: 'Fournisseur non retrouvé dans le libellé bancaire' })
  }
  const sens = sensContraireDit(piece, ligne)
  if (sens) signaux.push({ ok: false, texte: sens })
  return signaux
}

function signauxCotisation(cotisation: CotisationDeclaree, ligne: LigneBancaire): Signal[] {
  return [
    {
      ok: true,
      texte: cotisation.montant_verse != null ? 'Même montant que le versement déclaré' : 'Même montant que l’appel de cotisation',
    },
    { ok: true, texte: joursDEcart(ecartEnJours(cotisation.echeance, ligne.date), 'l’échéance') },
  ]
}

// L'ordre des pièces du choix à la main et les échéances qu'il offre : lib/choixALaMain.ts (le sens du mouvement d'abord, puis
// le montant identique, puis la date ; une échéance que la base refuserait toujours sur ce mouvement ne s'offre pas, et se compte).

function ListeSignaux({ signaux }: { signaux: Signal[] }) {
  return (
    <ul className="signaux-rapprochement">
      {signaux.map((s) => (
        <li key={s.texte} className={s.ok ? 'signal-concordant' : 'signal-reserve'}>
          {s.ok
            ? <IconCoche width={15} height={15} aria-hidden="true" />
            : <IconAttention width={15} height={15} aria-hidden="true" />}
          <span>{s.texte}</span>
        </li>
      ))}
    </ul>
  )
}

// `ligne` : le mouvement auquel la carte propose de l'associer. Une pièce qui porte une part personnelle garde son TTC, que ce
// mouvement aurait aligné : la carte le dit avant « Associer » (sql-15#1, lib/alignementBanque.ts).
function CartePiece({ piece, signaux, action, ligne }: { piece: Piece; signaux?: Signal[]; action?: ReactNode; ligne?: Pick<LigneBancaire, 'montant'> }) {
  return (
    <div className="carte-rapprochement">
      <div className="carte-rapprochement-entete">
        <div className="carte-rapprochement-titres">
          <strong className="nom-fichier">{piece.tiers?.trim() || piece.nom_fichier}</strong>
          <span>{piece.date_piece ? `Pièce du ${formatDate(piece.date_piece)}` : 'Pièce sans date'}</span>
        </div>
        <strong className="carte-rapprochement-montant">{formatMoney(piece.montant_ttc)}</strong>
      </div>
      {signaux && <ListeSignaux signaux={signaux} />}
      {ligne && alignementRetenuParLaPart(piece, ligne) && (
        <p className="fiche-mouvement-note" data-note="part-qui-garde-le-ttc">{AVIS_DE_LA_PART_QUI_GARDE_LE_TTC}</p>
      )}
      <div className="carte-rapprochement-actions">
        {/* Le justificatif s'ouvre à côté, sans quitter le mouvement : c'est ce qu'on regarde avant de
            confirmer (voir audit ergonomie comparatif). */}
        <button type="button" className="carte-rapprochement-lien" onClick={() => ouvrirJustificatif(fichierAMontrer(piece).chemin, piece.dossier_id)}>
          Voir le justificatif
        </button>
        {action}
      </div>
    </div>
  )
}

function CarteCotisation({ cotisation, signaux, action }: { cotisation: CotisationDeclaree; signaux?: Signal[]; action?: ReactNode }) {
  return (
    <div className="carte-rapprochement">
      <div className="carte-rapprochement-entete">
        <div className="carte-rapprochement-titres">
          <strong>Cotisation sociale</strong>
          <span>
            Échéance du {formatDate(cotisation.echeance)}
            {cotisation.previsionnel ? ' (prévisionnelle)' : ''}
          </span>
        </div>
        <strong className="carte-rapprochement-montant">{formatMoney(cotisation.montant_verse ?? cotisation.montant_appele)}</strong>
      </div>
      {signaux && <ListeSignaux signaux={signaux} />}
      {action && <div className="carte-rapprochement-actions">{action}</div>}
    </div>
  )
}

// Une déclaration que ce mouvement règle exactement : le montant concorde par construction (`declarationsDuMontant`), et
// la date dit que le prélèvement suit la période — un paiement de TVA vient après elle, jamais avant.
function signauxDeclarationTva(d: DeclarationTva, ligne: LigneBancaire): Signal[] {
  return [
    {
      ok: true,
      texte: ligne.montant > 0 ? 'Même montant que le remboursement encore attendu' : 'Même montant que la TVA qui reste à payer',
    },
    { ok: true, texte: joursDEcart(ecartEnJours(d.periode_fin, ligne.date), 'la fin de la période') },
  ]
}

// Une déclaration de TVA, du point de vue du mouvement : ce qu'elle fait payer pour un prélèvement, le remboursement
// qu'elle a demandé pour un encaissement — et ce que le relevé lui a déjà porté, quand il a été lu en entier (`suivi`).
function CarteDeclarationTva({ declaration, suivi, encaissement, signaux, action }: {
  declaration: DeclarationTva
  suivi: SuiviDeDeclaration<DeclarationTva, LigneBancaire> | null
  encaissement: boolean
  signaux?: Signal[]
  action?: ReactNode
}) {
  const etat = suivi ? (encaissement ? phraseDuRemboursement(suivi) : phraseDuPaiement(suivi)) : null
  return (
    <div className="carte-rapprochement">
      <div className="carte-rapprochement-entete">
        <div className="carte-rapprochement-titres">
          <strong>Déclaration de TVA {dePeriode(libellePeriode(declaration.periode_debut, declaration.periode_fin))}</strong>
          <span>
            {declaration.date_declaration ? `Déposée le ${formatDate(declaration.date_declaration)}` : 'Date de dépôt non renseignée'}
            {etat ? ` · ${etat}` : ''}
          </span>
        </div>
        <strong className="carte-rapprochement-montant">
          {formatMoney(encaissement ? declaration.remboursement_demande : aPayerDe(declaration))}
        </strong>
      </div>
      {signaux && <ListeSignaux signaux={signaux} />}
      {action && <div className="carte-rapprochement-actions">{action}</div>}
    </div>
  )
}

// Au centime, à la virgule : le champ est un texte que la règle commune relit (relecture du 18/12/2026).
const auCentimeSaisi = (n: number) => nombreEnSaisie(n, 2)

// Le formulaire d'un rapprochement d'emprunt : l'emprunt, puis — pour une échéance — son numéro, ses
// intérêts et son assurance, le capital recalculé à chaque frappe. Rendu à deux endroits de la fiche
// (proposé en tête, ou replié sous « Sans justificatif ») et sur un mouvement déjà rapproché, pour
// corriger le découpage : un seul composant, pour que les trois disent la même chose.
function FormulaireEmprunt({ ligne, emprunts, lignes, plausible, occupe, verbe, onRapprocherEmprunt, plan }: {
  ligne: LigneBancaire
  // Le plan comptable du dossier : les comptes que la fiche nomme sont ceux de ses rôles.
  plan: PlanComptable
  emprunts: Emprunt[]
  lignes: LigneBancaire[]
  plausible: EmpruntPlausible | null
  occupe: boolean
  verbe: string
  onRapprocherEmprunt: (empruntId: string, decoupage: DecoupageEcheance) => void
}) {
  const deblocage = estDeblocage(ligne)
  const occupeesDe = (e: Emprunt) => echeancesOccupees(lignes, e.id, ligne.id)
  // Le découpage de départ : celui que la base garde sur un mouvement déjà rapproché, celui de
  // l'échéance à laquelle le mouvement ressemble, sinon la proposition pour le seul emprunt du dossier.
  const [etatInitial] = useState(() => {
    const garde = decoupageDuMouvement(ligne)
    if (garde && ligne.emprunt_id) return { empruntId: ligne.emprunt_id, decoupage: garde }
    if (plausible) {
      return {
        empruntId: plausible.emprunt.id,
        decoupage: plausible.echeance ? decoupagePourEcheance(plausible.echeance, ligne) : { echeance: null, interets: 0, assurance: 0 },
      }
    }
    if (emprunts.length === 1) {
      return { empruntId: emprunts[0].id, decoupage: echeanceProposee(emprunts[0], ligne, occupeesDe(emprunts[0]))?.decoupage ?? null }
    }
    return { empruntId: '', decoupage: null }
  })
  const [empruntChoisi, setEmpruntChoisi] = useState(etatInitial.empruntId)
  const [echeanceSaisie, setEcheanceSaisie] = useState(etatInitial.decoupage?.echeance != null ? String(etatInitial.decoupage.echeance) : '')
  const [interetsSaisis, setInteretsSaisis] = useState(etatInitial.decoupage ? auCentimeSaisi(etatInitial.decoupage.interets) : '')
  const [assuranceSaisie, setAssuranceSaisie] = useState(etatInitial.decoupage ? auCentimeSaisi(etatInitial.decoupage.assurance) : '')

  const emprunt = empruntChoisi ? emprunts.find((e) => e.id === empruntChoisi) ?? null : null
  const occupees = emprunt ? occupeesDe(emprunt) : new Map<number, string>()
  const echeancier = emprunt ? genererEcheancier(emprunt) : []

  function poserDecoupage(d: DecoupageEcheance | null) {
    setEcheanceSaisie(d?.echeance != null ? String(d.echeance) : '')
    setInteretsSaisis(d ? auCentimeSaisi(d.interets) : '')
    setAssuranceSaisie(d ? auCentimeSaisi(d.assurance) : '')
  }

  // Changer d'emprunt repropose SON échéance ; changer de numéro repropose les intérêts de CE mois-là.
  // Les deux ne font que remplir des champs : rien ne s'écrit avant le clic.
  function choisirEmprunt(id: string) {
    setEmpruntChoisi(id)
    const e = emprunts.find((x) => x.id === id)
    poserDecoupage(e ? echeanceProposee(e, ligne, occupeesDe(e))?.decoupage ?? null : null)
  }

  function choisirEcheance(saisie: string) {
    setEcheanceSaisie(saisie)
    const l = echeancier.find((x) => String(x.numero) === saisie.trim())
    if (l) {
      const d = decoupagePourEcheance(l, ligne)
      setInteretsSaisis(auCentimeSaisi(d.interets))
      setAssuranceSaisie(auCentimeSaisi(d.assurance))
    }
  }

  // Lus par la règle de tout champ de nombre (lib/saisieDecimale.ts) ; ce qu'elle refuse se dit d'abord, sous le nom du champ.
  const lire = (saisie: string) => nombreAffichable(saisie, MONTANT_POSITIF) ?? Number.NaN
  const decoupage: DecoupageEcheance = deblocage
    ? { echeance: null, interets: 0, assurance: 0 }
    : { echeance: nombreAffichable(echeanceSaisie, ENTIER_POSITIF) ?? (echeanceSaisie.trim() === '' ? null : Number.NaN), interets: lire(interetsSaisis), assurance: lire(assuranceSaisie) }
  const refusDesChamps = deblocage ? null
    : refusDesSaisies([['Échéance n°', echeanceSaisie, ENTIER_POSITIF], ['Intérêts', interetsSaisis, MONTANT_POSITIF], ['Assurance', assuranceSaisie, MONTANT_POSITIF]])
  const champVide = !deblocage && (interetsSaisis.trim() === '' || assuranceSaisie.trim() === '')
  const refus = !emprunt
    ? null
    : refusEcheanceEmprunt(ligne)
      ?? (champVide ? 'Saisissez les intérêts et l’assurance — 0 s’il n’y en a pas.' : null)
      ?? refusDesChamps
      ?? refusDecoupage(ligne, emprunt, decoupage, occupees)
  const reference = !deblocage && decoupage.echeance != null ? echeancier.find((l) => l.numero === decoupage.echeance) ?? null : null
  const total = Math.round(Math.abs(ligne.montant) * 100)
  const ecartReference = reference ? total - Math.round(montantAttendu(reference) * 100) : 0
  const joursReference = reference ? ecartEnJours(reference.date, ligne.date) : 0
  const toutesPayees = !!emprunt && !deblocage && echeancier.every((l) => occupees.has(l.numero))

  return (
    <>
      <div className="field">
        <label htmlFor={`emprunt-${ligne.id}`}>Emprunt</label>
        <select id={`emprunt-${ligne.id}`} value={empruntChoisi} onChange={(e) => choisirEmprunt(e.target.value)}>
          <option value="">— Choisir —</option>
          {emprunts.map((e) => (
            <option key={e.id} value={e.id}>{e.nom}{e.organisme_preteur ? ` (${e.organisme_preteur})` : ''}</option>
          ))}
        </select>
      </div>
      {emprunt && deblocage && (
        <p className="fiche-mouvement-note">
          Les fonds d’un emprunt ne sont pas une recette : ils s’écrivent au crédit du compte {plan.emprunt}
          {' '}({LIBELLES_COMPTES[plan.emprunt] ?? plan.emprunt}), face à la banque. Capital de l’emprunt : {formatMoney(emprunt.capital_initial)}.
        </p>
      )}
      {emprunt && !deblocage && (
        <>
          {toutesPayees && (
            <p className="fiche-mouvement-note">Toutes les échéances de cet emprunt sont déjà rapprochées d’un mouvement.</p>
          )}
          <div className="fiche-mouvement-decoupage">
            <div className="field">
              <label htmlFor={`emprunt-echeance-${ligne.id}`}>Échéance n°</label>
              <ChampNombre
                id={`emprunt-echeance-${ligne.id}`}
                regles={ENTIER_POSITIF}
                value={echeanceSaisie}
                onChange={(e) => choisirEcheance(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor={`emprunt-interets-${ligne.id}`}>Intérêts ({plan.interets_emprunt})</label>
              <ChampNombre
                id={`emprunt-interets-${ligne.id}`}
                regles={MONTANT_POSITIF}
                value={interetsSaisis}
                onChange={(e) => setInteretsSaisis(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor={`emprunt-assurance-${ligne.id}`}>Assurance ({plan.assurance_emprunt})</label>
              <ChampNombre
                id={`emprunt-assurance-${ligne.id}`}
                regles={MONTANT_POSITIF}
                value={assuranceSaisie}
                onChange={(e) => setAssuranceSaisie(e.target.value)}
              />
            </div>
          </div>
          {reference && (
            <p className="fiche-mouvement-note">
              L’échéancier prévoit {formatMoney(montantAttendu(reference))} le {formatDate(reference.date)}, dont
              {' '}{formatMoney(reference.interets)} d’intérêts.
              {ecartReference > 0 && ` Le prélèvement porte ${formatMoney(ecartReference / 100)} de plus — le plus souvent l’assurance de l’emprunteur.`}
              {ecartReference < 0 && ` Le prélèvement est inférieur de ${formatMoney(-ecartReference / 100)} : vérifiez le numéro de l’échéance, ou le tableau de la banque.`}
              {joursReference > MARGE_PRELEVEMENT_JOURS && ` Cette échéance tombe à ${joursReference} jours du mouvement.`}
              {' '}Le tableau d’amortissement de la banque fait foi : corrigez les montants s’ils diffèrent.
            </p>
          )}
          {!refus && (
            <p className="fiche-mouvement-note">
              Capital remboursé : <strong>{formatMoney(capitalDeLEcheance(ligne, decoupage))}</strong> au compte {plan.emprunt},
              ni charge ni recette. Seuls les intérêts et l’assurance comptent dans la 2035.
            </p>
          )}
        </>
      )}
      {refus && <p className="fiche-mouvement-alerte">{refus}</p>}
      <div className="fiche-mouvement-boutons">
        <button
          type="button"
          className="btn btn-outline"
          disabled={!emprunt || !!refus || occupe}
          onClick={() => emprunt && onRapprocherEmprunt(emprunt.id, decoupage)}
        >
          {verbe}
        </button>
      </div>
    </>
  )
}

export default function FicheMouvement({
  ligne, plan, figeePar, venteDuMouvement, gestesDeVente, onClasserParEncaissements, onRetirerClassementParEncaissements,
  onRattacherEncaissement, onEnregistrerEncaissement, gestesDuDebit, onContrePasserEncaissement, pieces, piecesValidees, cotisations, categories, regles, reglesIncompletes, lignes, horsDesLots, candidatsDeLaVente, exemplairesDesSources, assujettiTva, compteDirigeant, modeComptable,
  piecesRapprochees, piecesFigees, piecesDesBiens, cotisationsRapprochees, changementDExercice, recurrence, navigation, occupe,
  onFermer, onRapprocher, onRapprocherCotisation, onVirementPersonnel, onIgnorer, onToujoursIgnorer, onRemettreATraiter,
  onAffecter, onRetirerAffectation, emprunts, empruntsIncomplets, onRapprocherEmprunt, onRetirerEmprunt,
  ventilations, ventilationsIncompletes, onVentiler, onRetirerVentilation,
  reglements, reglementsIncomplets, paiements, onReglerEnGroupe, onRetirerReglementGroupe, restesAPayer, payeesEnTrop,
  restesARegler, paiementsDeLaCaisseIncomplets, caisse, onEcrireCompteBilan, onRetirerCompteBilan, compteBancaire, refusDeLaBanque,
  paiementDeLaDetteReprise, onEcrirePaiementDeLaDetteReprise,
  onConfirmerVirementInterne,
  suivisTva, declarationsTvaIncompletes, releveIncomplet, onRapprocherDeclarationTva, onRetirerDeclarationTva,
  dossierId, envoisDuClient, accesDuReleve, piecesIncompletes, onDemanderAuClient,
  onEcarterProposition, onSupprimerMessage, assuranceMaladie, modeDeReglement,
}: FicheMouvementProps) {
  // Le focus perdu après un geste se rend dans la fiche (GESTES-Q1 (A), lib/focusApresGeste.ts) : son message, sinon son titre.
  const conteneurDuFocus = useFocusApresGeste<HTMLDivElement>(occupe)
  const libelleCompteDirigeant = LIBELLES_COMPTES[compteDirigeant] ?? compteDirigeant
  const fige = figeePar !== null
  // Une lecture partielle ne commande aucun paiement de pièce : le relevé, les parts des virements groupés ou les paiements par la
  // caisse (étape C9b) pas lus en entier, une pièce déjà payée par ce qui manque paraîtrait à payer — aucune ne s'associe d'ici,
  // ni ne se règle en groupe, et la fiche dit quelle lecture manque (fiche-mouvement-1#1, ventilation-groupe#1).
  const motifDesPiecesRetenues = releveIncomplet ?? reglementsIncomplets ?? paiementsDeLaCaisseIncomplets
  const piecesRetenues = motifDesPiecesRetenues !== null
  const phraseDesPiecesRetenues = releveIncomplet !== null
    ? `Le relevé n’a pas pu être lu en entier (${releveIncomplet}) : une pièce déjà payée par un mouvement non lu paraîtrait à payer`
    : reglementsIncomplets !== null
      ? `Les parts des virements qui règlent plusieurs pièces n’ont pas pu être lues en entier (${reglementsIncomplets}) : une pièce `
        + 'déjà payée par une part non lue paraîtrait à payer'
      : `Les paiements de pièces par la caisse n’ont pas pu être lus en entier (${paiementsDeLaCaisseIncomplets}) : une pièce payée `
        + 'en espèces paraîtrait à payer'
  // Le règlement groupé, suspendu sur les mêmes lectures : sa phrase nomme celle qui manque.
  const suspensionDuReglement = reglementsIncomplets !== null
    ? 'Les parts des règlements groupés n’ont pas pu être lues en entier : une pièce déjà payée peut paraître à régler.'
    : releveIncomplet !== null
      ? 'Le relevé n’a pas pu être lu en entier : une pièce déjà payée peut paraître à régler.'
      : paiementsDeLaCaisseIncomplets !== null
        ? 'Les paiements de pièces par la caisse n’ont pas pu être lus en entier : une pièce payée en espèces peut paraître à régler.'
        : null
  // Libre : la fiche d'hier. Sinon, ni section de classement ni geste sur le mouvement (voir `venteDuMouvement`).
  const libre = venteDuMouvement.etat === 'libre'
  const venteDuMouvementPorte = venteDuMouvement.etat === 'porte' ? venteDuMouvement.mouvement : null
  const pastilleVente = venteDuMouvementPorte ? pastilleDeVente(venteDuMouvementPorte) : null
  // Le rapprochement que propose l'encaissement d'une facture d'avant la bascule qui cite ce crédit (étape C6).
  const rapprochementPropose = rapprochementProposeParLEncaissement(candidatsDeLaVente, ligne, accesDuReleve.acces)
  // Le choix à la main ne s'applique qu'au clic sur « Associer », jamais au changement de la liste :
  // sur une liste déroulante qui a le focus, les flèches du clavier changent la valeur — et
  // rapprochaient donc, dans la fenêtre d'avant, la première pièce venue sans qu'on l'ait choisie.
  const [pieceChoisie, setPieceChoisie] = useState('')
  // La pièce dont ce mouvement serait le rejet, choisie à la main (REJET-Q1) : rapprochée au seul clic sur « Associer ».
  const [rejetChoisi, setRejetChoisi] = useState('')
  const [cotisationChoisie, setCotisationChoisie] = useState('')
  const aTraiter = ligne.statut === 'non_rapprochee'
  // La règle qui reconnaît ce mouvement, s'il est à traiter. Sa catégorie est PRÉSÉLECTIONNÉE, jamais
  // appliquée : l'affectation reste le clic de l'opérateur.
  const resultatRegle = aTraiter ? regleApplicable(ligne, regles) : null
  const regleProposee = resultatRegle?.etat === 'proposee' ? resultatRegle.regle : null
  // Affecté, la liste part de la catégorie en place : « Réaffecter » sans rien changer réécrit alors
  // l'écriture sur le compte ACTUEL de la catégorie — le geste qui répare une écriture périmée. À
  // traiter, elle part de la catégorie qu'une règle propose, quand elle en propose une.
  const [categorieChoisie, setCategorieChoisie] = useState(ligne.categorie_id ?? regleProposee?.categorie_id ?? '')
  // Le taux de TVA d'une recette : celui en place, sinon celui de la règle qui la propose — présélectionné
  // comme sa catégorie, jamais écrit sans le clic. '' tant qu'il n'est pas choisi.
  const [tauxChoisi, setTauxChoisi] = useState(() => {
    const garde = ligne.categorie_id ? ligne.taux_tva : regleProposee?.taux_tva
    return garde == null ? '' : String(garde)
  })
  // Retenir une règle : cochée à la main, jamais d'office — le motif décide de ce qu'elle désignera.
  const sens = sensDuMouvement(ligne)
  const [retenirRegle, setRetenirRegle] = useState(false)
  const [motifRegle, setMotifRegle] = useState(() => motifPropose(ligne, lignes) ?? '')
  const affecte = ligne.statut === 'rapprochee' && !!ligne.categorie_id
  const libelle = libelleExploitable(ligne) || ligne.libelle
  const sansObjet = mouvementRapprocheSansObjet(ligne)

  // L'emprunt de ce mouvement, et celui auquel il ressemble s'il est à traiter.
  const rapprocheEmprunt = ligne.statut === 'rapprochee' && !!ligne.emprunt_id
  const empruntLie = ligne.emprunt_id ? emprunts.find((e) => e.id === ligne.emprunt_id) ?? null : null
  const deblocage = estDeblocage(ligne)
  const plausible = aTraiter ? empruntPlausible(ligne, emprunts, lignes) : null
  const empruntOffert = aTraiter && ligne.montant !== 0 && (emprunts.length > 0 || !!empruntsIncomplets)
  const [empruntDeplie, setEmpruntDeplie] = useState(false)
  const [correctionDepliee, setCorrectionDepliee] = useState(false)

  // La ventilation : repliée tant qu'on ne la demande pas — la plupart des mouvements vont à UN compte.
  const ventile = ligne.statut === 'rapprochee' && ligne.ventilee
  const [ventilationDepliee, setVentilationDepliee] = useState(false)
  const [modificationDepliee, setModificationDepliee] = useState(false)
  // Défensif : la base écrit le drapeau et les parts ensemble, et vérifie leur somme. Jugé sur des parts
  // lues EN ENTIER seulement — sinon une part non lue passerait pour une part manquante.
  const ventilationIncoherente = ventile && !ventilationsIncompletes && ventilationsIncoherentes([ligne], ventilations).length > 0
  // Le taux d'une part de recette se dit à côté d'elle, tel qu'il s'applique AUJOURD'HUI — comme celui d'une
  // recette affectée : un dossier qui a cessé d'être assujetti garde le taux en base, mais ne l'écrit plus.
  const libellePart = (v: VentilationBancaire) => {
    if (v.part_personnelle) return `Part personnelle (${compteDirigeant})`
    const c = categories.find((x) => x.id === v.categorie_id)
    if (!c) return 'Catégorie non lue'
    const taux = tauxApplicable(assujettiTva, natureDuCompte(c.compte_comptable), v.taux_tva)
    return `${c.libelle} (${c.compte_comptable ?? 'sans compte'})${taux != null ? ` · TVA ${libelleTaux(taux)}` : ''}`
  }
  const categoriesDesParts = ventilations
    .map((v) => (v.categorie_id ? categories.find((c) => c.id === v.categorie_id) ?? null : null))
    .filter((c): c is Categorie => c !== null)
  const partsHorsResultat = categoriesDesParts.filter((c) => !natureDuCompte(c.compte_comptable))
  const partsSansPoste = categoriesDesParts.filter((c) => natureDuCompte(c.compte_comptable) && !c.poste_2035)
  // Les parts de recette SANS TAUX d'un dossier assujetti — ventilées avant qu'il le devienne : la pastille
  // « TVA à choisir » de la liste et le point de la Checklist envoient ici, la fiche dit laquelle et quoi faire.
  const partsRecetteSansTaux = ventilations.filter((v) => {
    const c = !v.part_personnelle && v.categorie_id ? categories.find((x) => x.id === v.categorie_id) : undefined
    return !!c && tauxRequis(assujettiTva, natureDuCompte(c.compte_comptable)) && v.taux_tva == null
  })

  // Le règlement de plusieurs pièces : replié tant qu'on ne le demande pas, comme la ventilation.
  const regleEnGroupe = ligne.statut === 'rapprochee' && ligne.reglement_groupe
  const [reglementDeplie, setReglementDeplie] = useState(false)
  const [modificationReglementDepliee, setModificationReglementDepliee] = useState(false)
  // Jugé sur des parts lues EN ENTIER seulement — une part non lue passerait pour une part manquante.
  const incoherencesGroupe = regleEnGroupe && !reglementsIncomplets ? reglementsGroupesIncoherents([ligne], reglements) : []
  const libellePieceReglee = (r: ReglementGroupe) => {
    if (!r.piece_id) return 'Pièce supprimée'
    const piece = pieces.find((p) => p.id === r.piece_id)
    if (!piece) return 'Pièce non lue'
    const montant = piece.montant_ttc == null
      ? 'montant non lu'
      : piece.montant_ttc < 0 ? `avoir de ${formatMoney(-piece.montant_ttc)}` : `facture de ${formatMoney(piece.montant_ttc)}`
    return `${nomDeLaPiece(piece)}${piece.date_piece ? ` — ${formatDate(piece.date_piece)}` : ''} (${montant})`
  }
  // Chaque part dans le SENS DU MOUVEMENT, comme le reste à répartir du formulaire : les parts font alors le
  // montant du virement, et l'avoir qu'il déduit y figure en négatif. Montrées toutes positives, deux
  // factures et un avoir paraîtraient faire plus que le virement.
  const partReglee = (r: ReglementGroupe) => r.montant * (Math.sign(ligne.montant) || 1)

  // UN COMPTE DE BILAN (lib/compteDeBilan.ts) : les deux comptes proposés sous la main, un autre au choix replié tant
  // qu'on ne le demande pas. Écrit, le mouvement se change de compte — la base remplace le compte et l'écriture — ou se
  // remet à traiter. Ce que la base refuserait est dit AVANT le clic : le refus du mouvement une fois, celui d'un compte
  // tapé sous la saisie — et chaque refus dit où va le mouvement.
  const surCompteDeBilan = ligne.statut === 'rapprochee' && !!ligne.compte_bilan
  const [autreCompteDeplie, setAutreCompteDeplie] = useState(false)
  const [compteSaisi, setCompteSaisi] = useState('')
  const [changementCompteDeplie, setChangementCompteDeplie] = useState(false)
  const refusDuMouvementSurBilan = refusMouvementCompteDeBilan(ligne)
  // Un crédit dont le libellé dit un versement d'espèces, dans un dossier qui tient (ou peut-être) une caisse : un symptôme, jamais
  // une preuve (lib/controlesDeLaCaisse.ts) — la fiche le dit avant qu'on le range en recette.
  const versementProbable = caisse.etat !== 'absente' && modeComptable === 'tresorerie' && caisse.tenue !== 'non'
    && ligne.montant > 0 && libelleDitUnVersementDEspeces(ligne)
  // LA CAISSE (ligne 26.6, étape C4). Classer ce mouvement sur la caisse, ou l'en retirer, change la caisse du jour : la base
  // refuse celle qui passerait sous zéro, et le dit avant le clic, sous ses mots. Pas lue en entier, rien ne s'y classe ni ne
  // s'en retire (une lecture partielle ne commande aucune écriture). Absente, ou en engagement : rien de plus qu'hier.
  const caisseTenable = caisse.etat !== 'absente' && modeComptable === 'tresorerie'
  const surLaCaisse = surCompteDeBilan && ligne.compte_bilan === plan.caisse
  const refusDeLaCaisse = (compte: string | null): string | null => {
    if (!caisseTenable) return null
    const versLaCaisse = compte === plan.caisse
    if (!versLaCaisse && !surLaCaisse) return null
    if (caisse.etat === 'pas_lue') {
      return `La caisse n’est pas lue en entier (${caisse.motif}) : ce mouvement ne s’y classe ni ne s’en retire avant. Rechargez la page.`
    }
    if (caisse.etat !== 'lue') return null
    if (versLaCaisse) return surLaCaisse ? null : caisse.refusDuClassement
    return caisse.refusDuRetrait
  }
  // UNE CAISSE MUETTE : un dossier sans opération de caisse, sa caisse vide ce jour-là, et un mouvement que rien ne relie aux
  // espèces — ni son libellé ni son classement. La fiche n'y parle pas de la caisse : sinon le solde nul et le refus d'un
  // versement se diraient sur chaque mouvement de chaque dossier qui ne tient pas de caisse. Un crédit n'y voit pas « Versement
  // d'espèces », que la base refuserait ; un débit le garde (des espèces retirées pour ouvrir la caisse), et un compte tapé se
  // juge toujours (`refusSaisie`).
  const caisseMuette = caisseTenable && caisse.etat === 'lue' && caisse.tenue === 'non' && caisse.soldeSans === 0
    && !surLaCaisse && !libelleDitUnVersementDEspeces(ligne)
  const refusDuCompteDeBilan = (compte: string | null) =>
    refusDuMouvementSurBilan ?? refusCompteDeBilanAuPlan(compte, modeComptable, compteDirigeant, plan) ?? refusDeLaCaisse(compte)
  const saisieCompte = lireCompteSaisi(compteSaisi)
  // Rien de tapé n'est pas un refus : le bouton attend, sans message en rouge.
  const refusSaisie = saisieCompte.refus
    ?? (saisieCompte.compte ? refusCompteDeBilanAuPlan(saisieCompte.compte, modeComptable, compteDirigeant, plan) ?? refusDeLaCaisse(saisieCompte.compte) : null)
  const libelleSaisi = saisieCompte.compte ? libelleDuCompteDeBilan(saisieCompte.compte) : null
  const comptesProposes = comptesDeBilanProposes(plan, modeComptable)
  const compteDeBilanPropose = surCompteDeBilan ? comptesProposes.find((c) => c.compte === ligne.compte_bilan) ?? null : null
  const libelleCompteDeBilan = ligne.compte_bilan ? libelleDuCompteDeBilan(ligne.compte_bilan) : null

  // LE PAIEMENT D'UNE DÉCLARATION DE TVA (lib/liquidationTva.ts). Proposée : celle dont ce mouvement règle EXACTEMENT le
  // reste — et une seule ; plusieurs, elles sont toutes montrées, aucune mise en avant. Au choix : celles qui ont une TVA
  // à payer (un prélèvement) ou un remboursement demandé (un encaissement), la plus probable d'abord. Rapproché, le
  // mouvement se rapproche d'une autre déclaration — replié tant qu'on ne le demande pas — ou s'annule.
  const paieUneDeclaration = ligne.statut === 'rapprochee' && !!ligne.declaration_tva_id
  const suiviPaye = paieUneDeclaration ? suivisTva.find((s) => s.declaration.id === ligne.declaration_tva_id) ?? null : null
  const declarationsExactes = aTraiter && !fige && !releveIncomplet ? declarationsDuMontant(ligne, suivisTva) : []
  const declarationTvaProposee = declarationsExactes.length === 1 ? declarationsExactes[0] : null
  const declarationsAuChoix = (aTraiter || paieUneDeclaration) && !fige ? declarationsPourLeMouvement(ligne, suivisTva) : []
  const tvaOfferte = aTraiter && ligne.montant !== 0 && (suivisTva.length > 0 || !!declarationsTvaIncompletes)
  const [declarationChoisie, setDeclarationChoisie] = useState('')
  const [changementDeclarationDeplie, setChangementDeclarationDeplie] = useState(false)
  const declarationCible = declarationsAuChoix.find((d) => d.id === declarationChoisie) ?? null
  const refusDeclarationChoisie = declarationCible ? refusPaiementTva(ligne, declarationCible) : null
  const encaissement = ligne.montant > 0
  // Ce qu'une déclaration attend et ce qu'elle a reçu, dit de son point de vue : la TVA à payer pour un prélèvement, le
  // remboursement demandé pour un encaissement. Rien de ce qu'elle a reçu sur un relevé lu en partie.
  const libelleDeclarationTva = (d: DeclarationTva): string => {
    const periode = libellePeriode(d.periode_debut, d.periode_fin)
    const suivi = suivisTva.find((x) => x.declaration.id === d.id)
    if (!suivi) return periode
    if (encaissement) {
      const demande = `remboursement demandé ${formatMoney(suivi.remboursementDemande)}`
      return releveIncomplet || suivi.rembourse === 0 ? `${periode} — ${demande}` : `${periode} — ${demande}, reçu ${formatMoney(suivi.rembourse)}`
    }
    const aPayer = `TVA à payer ${formatMoney(suivi.aPayer)}`
    return releveIncomplet || suivi.paye === 0 ? `${periode} — ${aPayer}` : `${periode} — ${aPayer}, payé ${formatMoney(suivi.paye)}`
  }
  const noteEcritureTva = encaissement
    ? `Ni charge ni recette : le remboursement solde le crédit de TVA dont il a été demandé le remboursement (${plan.remboursement_tva_demande}), face à la banque.`
    : `Ni charge ni recette : le prélèvement solde la TVA à décaisser (${plan.tva_a_decaisser}), face à la banque.`

  // Ce qui se propose à l'affectation : les catégories d'un compte de résultat, dans l'ordre du sens
  // du mouvement — les recettes d'abord pour un encaissement, les dépenses d'abord pour un paiement.
  const categorieAffectee = ligne.categorie_id ? categories.find((c) => c.id === ligne.categorie_id) ?? null : null
  const natureAffectee = categorieAffectee ? natureDuCompte(categorieAffectee.compte_comptable) : null
  // Le taux de la recette affectée, tel qu'il s'applique AUJOURD'HUI : un dossier qui a cessé d'être assujetti
  // garde le taux en base, mais ne l'écrit plus — le montrer ferait croire à une TVA que rien ne déclare.
  const tauxAffecte = affecte ? tauxApplicable(assujettiTva, natureAffectee, ligne.taux_tva) : null
  const categoriesRecettes = categories.filter((c) => natureDuCompte(c.compte_comptable) === 'recette')
  const categoriesDepenses = categories.filter((c) => natureDuCompte(c.compte_comptable) === 'depense')
  const groupesDeCategories = ligne.montant >= 0
    ? [{ titre: 'Recettes', liste: categoriesRecettes }, { titre: 'Dépenses', liste: categoriesDepenses }]
    : [{ titre: 'Dépenses', liste: categoriesDepenses }, { titre: 'Recettes', liste: categoriesRecettes }]
  const categorieCible = categorieChoisie ? categories.find((c) => c.id === categorieChoisie) ?? null : null
  const natureCible = categorieCible ? natureDuCompte(categorieCible.compte_comptable) : null
  // Le taux n'est demandé — et n'est envoyé — que pour une recette d'un dossier assujetti.
  const tauxDemande = tauxRequis(assujettiTva, natureCible)
  const taux = tauxDemande && tauxChoisi !== '' ? Number(tauxChoisi) : null
  const refus = categorieCible ? refusAffectation(ligne, categorieCible, assujettiTva, taux) : null
  // Le taux qui manque n'est pas une faute : c'est la question que la liste des taux pose. Le bouton
  // attend, sans message en rouge.
  const tauxManquant = tauxDemande && taux == null
  const inhabituel = !refus && natureCible ? sensInhabituel(ligne, natureCible) : false
  const ventilationTva = taux ? horsTaxeEtTva(ligne.montant, taux) : null

  // Ce que la règle retenue désignerait, et pourquoi elle ne peut pas l'être.
  const refusRegle = retenirRegle ? refusMotif(motifRegle) : null
  const motifNormalise = normaliserPourRegle(motifRegle)
  const autresCouverts = retenirRegle && sens && !refusRegle
    ? mouvementsCouverts(motifNormalise, sens, lignes, horsDesLots).filter((l) => l.id !== ligne.id).length
    : 0
  const regleRemplacee = retenirRegle && sens
    ? regles.find((r) => r.motif === motifNormalise && r.sens === sens) ?? null
    : null
  const regleBloquee = retenirRegle && (!!refusRegle || !!reglesIncompletes || !sens)
  // Ce qu'un rapprochement ne peut plus toucher : les pièces payées, et celles qu'un exercice validé a figées (voir
  // `piecesFigees`).
  const horsRapprochement: ReadonlySet<string> = piecesFigees.size === 0
    ? piecesRapprochees
    : new Set([...piecesRapprochees, ...piecesFigees])
  // Un paiement dont la pièce est peut-être au dossier : l'affecter compterait la dépense deux fois
  // (voir `justificatifPossible`). Dit avant le clic, jamais refusé : c'est l'opérateur qui sait.
  const justificatifAttendu = aTraiter
    ? justificatifPossible(ligne, {
      pieces: horsDesNotesDeLExploitant(pieces, modeComptable), piecesRapprochees: horsRapprochement, restesARegler, paiements, cotisations, cotisationsRapprochees, ventes: candidatsDeLaVente,
      facturesSources: exemplairesDesSources.sources,
    })
    : null

  // Même précédence que le rapprochement automatique : une pièce avant une échéance, une échéance
  // avant une récurrence. Ce n'est pas un arbitrage entre égaux mais une règle de l'écran.
  // L'EXEMPLAIRE QUE L'ENCAISSEMENT PROPOSE (étape C6) reste parmi les candidates : `candidatsPieces` n'écarte que celui
  // d'une facture SOURCE, et celui d'une facture d'avant la bascule, du montant et de la date, fait encore une égalité
  // avec une autre pièce. Le retirer ici promouvait l'autre en « Pièce proposée » sous le bouton principal, ou, seul
  // candidat, laissait la place à « Ignorer, comme les N précédents » — le geste que C6 écarte. Il ne se retire qu'à
  // l'affichage des cartes, puisque la section C6 le montre déjà, et rien d'autre n'est alors proposé (`proposeeParLEncaissement`).
  // En trésorerie, la note de frais de l'exploitant n'est le justificatif d'aucun mouvement (conception 58, § 2.1 ;
  // lib/noteDeFraisEnTresorerie.ts) : ni proposée, ni au choix, ni au règlement groupé. Le débit qui la rembourse peut-être
  // se propose en mouvement personnel (`noteRembourseePeutEtre`), dans les quatre-vingt-douze jours qui suivent la note (NDF-Q1).
  const justificatifsDuReleve = horsDesNotesDeLExploitant(piecesValidees, modeComptable)
  const piecesCandidates = aTraiter
    ? candidatsPieces(ligne, justificatifsDuReleve, horsRapprochement, exemplairesDesSources.sources)
    : []
  const noteRembourseePeutEtre = aTraiter
    ? notesRembourseesPeutEtre(ligne, pieces, piecesRapprochees, exemplairesDesSources.sources, modeComptable)[0] ?? null
    : null
  const proposeeParLEncaissement = aTraiter && rapprochementPropose?.pieceId != null
  const piecesCandidatesAffichees = proposeeParLEncaissement
    ? piecesCandidates.filter((p) => p.id !== rapprochementPropose?.pieceId)
    : piecesCandidates
  // La pièce figée qu'on aurait proposée : elle ne se rapproche plus, et la fiche le dit au lieu de la taire — un mouvement
  // du même montant qu'une note de frais d'un exercice validé en est souvent le remboursement.
  const figeeDeMemeMontant = aTraiter && piecesFigees.size > 0
    ? candidatsPieces(ligne, justificatifsDuReleve.filter((p) => piecesFigees.has(p.id)), piecesRapprochees, exemplairesDesSources.sources)[0] ?? null
    : null
  // UNE PIÈCE ET UNE ÉCHÉANCE QUI CONVIENNENT TOUTES DEUX (RAPP2-Q1 (A), réponse du cabinet du 12/12/2026) : l'avis d'appel de
  // l'Urssaf déposé en pièce, et la même échéance saisie dans Cotisations, du même montant et à la même date. La fiche proposait
  // la pièce en tête et taisait l'échéance, moins prudente que les deux lots, qui ne tranchent plus (RAPP-Q1). Elle les montre
  // « aussi bien », sans geste principal : l'opérateur choisit (`pieceEtEcheance`). Le MÊME calcul que le lot « Valider et
  // rapprocher » (`echeancesEnFace`, lib/appariementBanque.ts, dans la fenêtre de l'appariement) : une paire que ce lot laisse
  // « à trancher » parce qu'une échéance attend aussi le mouvement ne s'ouvre plus sur la pièce seule, l'échéance tue.
  const echeancesProches = aTraiter && !proposeeParLEncaissement
    ? candidatsCotisations(ligne, cotisations, cotisationsRapprochees)
    : []
  const echeancesFaceAuxPieces = aTraiter && !proposeeParLEncaissement && piecesCandidates.length > 0
    ? echeancesEnFace(ligne, cotisations, cotisationsRapprochees)
    : []
  const pieceEtEcheance = echeancesFaceAuxPieces.length > 0
  const echeancesCandidates = piecesCandidates.length === 0 ? echeancesProches : []

  const piecePayee = ligne.piece_id ? pieces.find((p) => p.id === ligne.piece_id) ?? null : null
  const cotisationPayee = ligne.cotisation_id ? cotisations.find((c) => c.id === ligne.cotisation_id) ?? null : null
  // Un rapprochement d'échéance S'ÉCRIT (lib/cotisationRapprochee.ts) : ce que la base refuserait — une
  // CSG-CRDS plus grande que le mouvement, une échéance de zéro euro, un sens contraire — est dit AVANT
  // le clic, et le bouton se grise. Le même refus dit, sur un rapprochement déjà posé, pourquoi il ne
  // s'écrit pas.
  const refusEcheance = (c: CotisationDeclaree) => refusRapprochementCotisation(ligne, c, modeComptable)
  const refusEcheancePayee = cotisationPayee ? refusEcheance(cotisationPayee) : null
  // Comment elle s'écrit, hors banque : la cotisation au 646000, sa CSG-CRDS au 108000 en trésorerie — ceux du plan.
  const ecritureEcheancePayee = cotisationPayee && !refusEcheancePayee
    ? ecritureDeLaCotisation(ligne, cotisationPayee, modeComptable, plan).filter((l) => l.compte !== plan.banque)
    : []
  // Seconde copie de la pastille de la liste, gardée par son propre test : le panneau est l'écran où
  // l'on ARBITRE, donc celui où l'écart doit se lire. Jugé sur le total payé de chaque pièce.
  const pastillesPaiement = pastillesDePaiement(piecesPayeesPar(ligne, reglements), restesAPayer, payeesEnTrop, ligne.reglement_groupe)

  // UNE PIÈCE PAYÉE EN PARTIE S'OFFRE ENCORE AU CHOIX, POUR SON RESTE : un acompte, puis le solde par un autre virement
  // qui ne paie qu'elle. Tenue pour rapprochée dès son premier paiement, elle ne s'offrait plus au second — et le
  // règlement groupé exige deux pièces —, si bien que son reste ne se rapprochait de rien et qu'elle restait « payée en
  // partie », ce que la validation de son exercice refuse. Elle n'est jamais PROPOSÉE : le rapprochement certain compare
  // le montant de la pièce, et un solde peut arriver des semaines après la facture. C'est l'opérateur qui la choisit, et
  // ce qui dépasserait son reste est refusé avant le clic (`refusSecondPaiement`).
  const horsChoix: ReadonlySet<string> = restesARegler.size === 0
    ? horsRapprochement
    : new Set([...horsRapprochement].filter((id) => !restesARegler.has(id) || piecesFigees.has(id)))
  const montantAttendu = (p: Piece) => restesARegler.get(p.id) ?? p.montant_ttc
  const piecesAuChoix = aTraiter
    ? piecesDuChoixOrdonnees(
      pieces.filter((p) => !horsChoix.has(p.id) && !exemplaireDUneSource(p, exemplairesDesSources.sources) && !estNoteDeLExploitant(p, modeComptable)),
      ligne, montantAttendu)
    : []
  const pieceChoisieDejaPayee = pieceChoisie && restesARegler.has(pieceChoisie)
    ? piecesAuChoix.find((p) => p.id === pieceChoisie) ?? null
    : null
  const refusPieceChoisie = pieceChoisieDejaPayee
    ? refusSecondPaiement(ligne, pieceChoisieDejaPayee, paiements.get(pieceChoisieDejaPayee.id) ?? [])
    : null
  // LA REPRISE D'UN PAIEMENT REJETÉ (REJET-Q1) : la pièce dont les paiements se soldent à zéro s'offre pour son montant
  // entier ; la fiche le dit, et ce que la reprise change à la 2035.
  const repriseChoisie = pieceChoisieDejaPayee !== null
    && paiementNet(paiements.get(pieceChoisieDejaPayee.id) ?? []).centimes === 0
  // Ce que la 2035 retient d'une pièce avant de la répartir par date : sa part personnelle, son bien, son poste (moteur-2035-paiements#1).
  const contexteDeLa2035 = (): ContexteDeLa2035 => ({ categories, partsPersonnelles: partsPersonnellesPourLesMoteurs(pieces), piecesDesBiens })
  const effetDeLaReprise = repriseChoisie && pieceChoisieDejaPayee && !refusPieceChoisie
    ? phrasesDeLEffet(effetDuPaiementAjoute(
      pieceChoisieDejaPayee, paiements.get(pieceChoisieDejaPayee.id) ?? [], ligne, modeComptable, assujettiTva, contexteDeLa2035(),
    ), pieceChoisieDejaPayee)
    : []

  // LE REJET D'UN PAIEMENT (REJET-Q1 ; lib/rejetDuPaiement.ts) : les pièces dont ce mouvement défait un paiement — rapproché
  // d'elle seule, de son montant au centime, de l'autre sens, daté au plus tard le jour du mouvement. Sur un relevé, des parts
  // et une caisse lus en entier seulement — un paiement non lu ferait accepter un rejet de trop —, jamais une pièce figée ni
  // l'exemplaire d'une facture source. Un rejet partiel, ou celui d'un virement groupé, ne s'offre pas : il se classe à part.
  // La proposition, en tête, demande que ce paiement tombe dans les huit semaines, et jamais à égalité ; le choix à la main
  // reste, et rien ne part avant le clic sur « Associer ». Aucun lot ne prend un rejet.
  const rejetsLisibles = aTraiter && libre && !fige && !piecesRetenues && releveIncomplet === null && reglementsIncomplets === null
  const exclusDuRejet: ReadonlySet<string> = new Set([
    ...piecesFigees, ...pieces.filter((p) => exemplaireDUneSource(p, exemplairesDesSources.sources)).map((p) => p.id),
  ])
  const rejets = rejetsLisibles ? piecesDuRejet(ligne, pieces, paiements, exclusDuRejet) : []
  const rejetEnTete = rejetPropose(rejets)
  // Un prélèvement qui règle exactement une déclaration de TVA n'est pas « comme les précédents ignorés » : la TVA
  // payée s'écrit, et l'ignorer la laisserait au 445510. De même d'une échéance d'emprunt plausible, d'un rejet proposé ou
  // du remboursement possible d'une note (fiche-mouvement-2#2) : la fiche les propose, ne pas les comptabiliser les ferait
  // sortir du FEC et de la 2035 — la récurrence d'un mouvement personnel, elle, concorde avec la note et reste.
  const recurrent = aTraiter && piecesCandidates.length === 0 && echeancesCandidates.length === 0 && declarationsExactes.length === 0
    && !proposeeParLEncaissement && !plausible && rejetEnTete === null
    && !(noteRembourseePeutEtre && recurrence?.action === 'ignorer')
    ? recurrence
    : null
  const rejetsSignales = rejets.filter((r) => r.signal).length
  const rejetAuChoix = rejetChoisi ? rejets.find((r) => r.piece.id === rejetChoisi) ?? null : null
  const effetDuRejet = (piece: Piece) =>
    phrasesDeLEffet(effetDuPaiementAjoute(piece, paiements.get(piece.id) ?? [], ligne, modeComptable, assujettiTva, contexteDeLa2035()), piece)
  // La pièce choisie à la main, de sens contraire : dit avant le clic, jamais refusé (`sensContraireDit`).
  const pieceChoisieAuChoix = pieceChoisie ? piecesAuChoix.find((p) => p.id === pieceChoisie) ?? null : null
  const sensDeLaPieceChoisie = pieceChoisieAuChoix ? sensContraireDit(pieceChoisieAuChoix, ligne) : null
  const echeancesDuChoixALaMain = aTraiter ? echeancesDuChoix(cotisations, cotisationsRapprochees, ligne) : { offertes: [], ecartees: 0 }
  const cotisationsAuChoix = echeancesDuChoixALaMain.offertes
  const phraseEcheancesEcartees = phraseDesEcheancesEcartees(echeancesDuChoixALaMain.ecartees, ligne)
  const echeanceChoisie = cotisationChoisie ? cotisationsAuChoix.find((c) => c.id === cotisationChoisie) ?? null : null
  const refusChoix = echeanceChoisie ? refusEcheance(echeanceChoisie) : null
  // Ce que le geste changerait à l'exercice où l'échéance compte : dit, jamais refusé ; rien sur un mouvement figé (aucun geste).
  const avisDExercice = (c: CotisationDeclaree) => (fige || changementDExercice === null ? null : changementDExercice(c))
  const avisDExerciceDit = (c: CotisationDeclaree): ReactNode => {
    const avis = avisDExercice(c)
    return avis ? <p className="fiche-mouvement-note" data-avis="changement-d-exercice">{avis}</p> : null
  }
  // Pourquoi rien n'est proposé, dit plutôt que deviné (voir audit ergonomie comparatif) : deux listes
  // vides ne disent pas si le dossier n'a rien à associer, ou si tout est déjà rapproché ailleurs.
  const aucuneReference = pieces.length === 0 && cotisations.length === 0
  // Une échéance écartée parce que la base la refuserait sur ce mouvement n'est pas « déjà rapprochée » : sa phrase le dit.
  const toutDejaRapproche = !aucuneReference && piecesAuChoix.length === 0 && cotisationsAuChoix.length === 0
    && echeancesDuChoixALaMain.ecartees === 0
  // Une pièce figée n'est pas « déjà rapprochée » : quand il en reste, la phrase le dit.
  const figeesSansPaiement = pieces.some((p) => piecesFigees.has(p.id) && !piecesRapprochees.has(p.id))
  // Les pièces qu'un règlement groupé peut offrir : pas une pièce figée, sauf si ce règlement la porte déjà — ses parts
  // doivent rester lisibles.
  const dansCeReglement = new Set(reglements.map((r) => r.piece_id))
  const piecesReglables = pieces.filter((p) => dansCeReglement.has(p.id)
    || (!piecesFigees.has(p.id) && !estNoteDeLExploitant(p, modeComptable)))
  // Une pièce que le client a proposée, et pas retirée, est une proposition aussi : « Aucune pièce proposée » la
  // contredirait, et le choix à la main devient celui d'une AUTRE pièce.
  const proposeeParLeClient = envoisDuClient.etat === 'lus'
    && envoisDuClient.propositions.some((p) => p.ligne_bancaire_id === ligne.id && p.retire_le === null)
  const unePropositionExiste = piecesCandidates.length > 0 || echeancesCandidates.length > 0 || proposeeParLeClient || rejetEnTete !== null
    || rapprochementPropose?.pieceId != null

  // LA PIÈCE PROPOSÉE PAR LE CLIENT passe par le MÊME chemin que le choix à la main : les pièces hors du choix (payées,
  // figées), le reste d'une pièce payée en partie et son refus (`refusSecondPaiement`). Les parts d'un virement groupé ne
  // disent la pièce retenue que lues en entier.
  const contexteDeLaProposition = (pieceId: string): ContexteDeLaProposition => {
    const piece = pieces.find((p) => p.id === pieceId) ?? null
    const paiementsDeLaPiece = paiements.get(pieceId) ?? []
    return {
      ligne, figeePar, pieces, piecesLuesEnEntier: piecesIncompletes === null,
      piecesDuReglement: reglementsIncomplets ? null : reglements.map((r) => r.piece_id).filter((id): id is string => id !== null),
      piecesFigees, horsRapprochement, restesARegler, paiementsDeLaPiece,
      refusSecondPaiement: piece && restesARegler.has(pieceId) ? refusSecondPaiement(ligne, piece, paiementsDeLaPiece) : null,
      // Les pièces de `piecesDuRejet` sont celles que `rejetAccepte` admet : le même jugement que le choix à la main.
      rejetAccepte: rejets.some((r) => r.piece.id === pieceId),
      exemplairesDesSources: exemplairesDesSources.raisons,
    }
  }

  // La liste des catégories et son bouton. Le refus que la base opposerait est dit AVANT le clic, et
  // le bouton se grise ; un encaissement rangé sur une dépense (ou l'inverse) n'est pas refusé — c'est
  // un remboursement, légitime — mais il est nommé, parce que c'est aussi l'erreur la plus facile.
  function choixDeCategorie(verbe: string): ReactNode {
    if (categoriesRecettes.length + categoriesDepenses.length === 0) {
      return (
        <p className="fiche-mouvement-note">
          Aucune catégorie de ce dossier n’a de compte de charge ou de produit (classe 6 ou 7) : il en
          faut un pour affecter ce mouvement.
        </p>
      )
    }
    return (
      <div className="field">
        <label htmlFor="affecter-categorie">Catégorie</label>
        <div className="fiche-mouvement-choix">
          <select id="affecter-categorie" value={categorieChoisie} onChange={(e) => setCategorieChoisie(e.target.value)}>
            <option value="">— Choisir —</option>
            {groupesDeCategories.filter((g) => g.liste.length > 0).map((g) => (
              <optgroup key={g.titre} label={g.titre}>
                {g.liste.map((c) => (
                  <option key={c.id} value={c.id}>{c.libelle} ({c.compte_comptable})</option>
                ))}
              </optgroup>
            ))}
          </select>
          <button
            type="button"
            className="btn btn-outline"
            disabled={!categorieCible || !!refus || occupe || regleBloquee}
            onClick={() => onAffecter(categorieChoisie, retenirRegle ? motifNormalise : null, taux)}
          >
            {verbe}
          </button>
        </div>
        {tauxDemande && (
          <div className="fiche-mouvement-taux">
            <label htmlFor="affecter-taux">Taux de TVA de cette recette</label>
            <select id="affecter-taux" value={tauxChoisi} onChange={(e) => setTauxChoisi(e.target.value)}>
              <option value="">— Choisir le taux —</option>
              {TAUX_TVA_RELEVE.map((t) => (
                <option key={t} value={String(t)}>{t === 0 ? 'Exonérée ou non imposable' : libelleTaux(t)}</option>
              ))}
            </select>
            <p className="fiche-mouvement-note">
              {tauxManquant
                ? 'Le dossier est assujetti à la TVA, et le relevé ne dit pas celle d’une recette : choisissez son taux. Rien n’est deviné.'
                : ventilationTva
                  ? `Recette au hors taxe : ${formatMoney(ventilationTva.ht)} · TVA collectée (${plan.tva_collectee}) : ${formatMoney(ventilationTva.tva)}. Elle entre dans la CA3 à la date du mouvement.`
                  : 'Sans TVA : la recette entière, en E2 de la CA3 (opérations non imposables).'}
            </p>
          </div>
        )}
        {regleProposee && categorieChoisie === regleProposee.categorie_id && (
          <p className="fiche-mouvement-note">
            Une règle range les {regleProposee.sens === 'encaissement' ? 'encaissements' : 'paiements'} contenant
            {' '}« {regleProposee.motif} » dans cette catégorie
            {tauxDemande && regleProposee.taux_tva != null ? `, ${regleProposee.taux_tva === 0 ? 'sans TVA' : `à ${libelleTaux(regleProposee.taux_tva)}`}` : ''}
            {' '}: elle est présélectionnée, rien n’est écrit sans votre clic.
          </p>
        )}
        {resultatRegle?.etat === 'conflit' && (
          <p className="fiche-mouvement-alerte">
            Plusieurs règles reconnaissent ce libellé sans s’accorder sur la catégorie
            ({resultatRegle.regles.map((r) => `« ${r.motif} »`).join(', ')}) : choisissez-la ici, et retirez dans Banque
            la règle qui n’a pas lieu d’être.
          </p>
        )}
        {refus && !tauxManquant && <p className="fiche-mouvement-alerte">{refus}</p>}
        {inhabituel && (
          <p className="fiche-mouvement-alerte">
            {ligne.montant > 0
              ? 'C’est un encaissement, et cette catégorie est une dépense : il la diminuera, comme un remboursement. Si c’est une recette — des honoraires encaissés —, choisissez une catégorie de recettes.'
              : 'C’est un paiement, et cette catégorie est une recette : il la diminuera, comme un remboursement consenti. Si c’est une dépense, choisissez une catégorie de dépenses.'}
          </p>
        )}
        {sens && (
          <div className="fiche-mouvement-regle">
            <label className="fiche-mouvement-case">
              <input
                type="checkbox"
                checked={retenirRegle}
                disabled={!!reglesIncompletes}
                onChange={(e) => setRetenirRegle(e.target.checked)}
              />
              Retenir : proposer aussi les autres {sens === 'encaissement' ? 'encaissements' : 'paiements'} dont le libellé contient…
            </label>
            {reglesIncompletes && (
              <p className="fiche-mouvement-note">
                Les règles d’affectation n’ont pas pu être lues en entier : on ne peut pas savoir laquelle une
                nouvelle remplacerait. Rechargez la page pour en retenir une.
              </p>
            )}
            {retenirRegle && (
              <>
                <input
                  type="text"
                  aria-label="Motif de la règle"
                  value={motifRegle}
                  onChange={(e) => setMotifRegle(e.target.value)}
                  placeholder="un mot du libellé qui nomme ce tiers"
                />
                {refusRegle ? (
                  <p className="fiche-mouvement-alerte">{refusRegle}</p>
                ) : (
                  <p className="fiche-mouvement-note">
                    {autresCouverts === 0
                      ? 'Aucun autre mouvement à traiter ne le contient pour l’instant : la règle servira aux prochains relevés.'
                      : `${autresCouverts} autre${autresCouverts > 1 ? 's' : ''} mouvement${autresCouverts > 1 ? 's' : ''} à traiter le contien${autresCouverts > 1 ? 'nent' : 't'} : ${autresCouverts > 1 ? 'ils seront proposés' : 'il sera proposé'} dans « Affectations proposées », et rien ne sera écrit sans votre clic.`}
                    {regleRemplacee && regleRemplacee.categorie_id !== categorieChoisie && (
                      ` Elle remplacera la règle qui les range en « ${categories.find((c) => c.id === regleRemplacee.categorie_id)?.libelle ?? 'catégorie non lue'} ».`
                    )}
                  </p>
                )}
              </>
            )}
          </div>
        )}
      </div>
    )
  }

  // LA CAISSE SUR LA FICHE (étape C4) : le solde de la caisse ce jour-là, avant et après ce mouvement classé sur elle — « Versement
  // d'espèces » pour un crédit, « Retrait d'espèces pour la caisse » pour un débit —, et le refus de la base sous ses mots quand le
  // geste la rendrait négative. Pas lue en entier, la phrase le dit et rien ne se classe. Absente : rien.
  function noteDeLaCaisse(): ReactNode {
    if (!caisseTenable || surLaCaisse) return null
    if (caisse.etat === 'pas_lue') return <p className="fiche-mouvement-alerte">{refusDeLaCaisse(plan.caisse)}</p>
    if (caisse.etat !== 'lue' || caisseMuette) return null
    const nom = ligne.montant > 0 ? 'Versement d’espèces' : 'Retrait d’espèces pour la caisse'
    return (
      <>
        <p className="fiche-mouvement-note">
          Avant ce mouvement, la caisse du {formatDate(ligne.date)} est de {euros(caisse.soldeSans)} ; classé « {nom} », elle
          serait de {euros(caisse.soldeAvec)}.
        </p>
        {caisse.refusDuClassement && <p className="fiche-mouvement-alerte">{caisse.refusDuClassement}</p>}
      </>
    )
  }

  // Les comptes de bilan proposés, d'un clic, et un compte au choix. Rendu sur un mouvement à traiter et, replié, sur un
  // mouvement déjà écrit sur un compte de bilan — pour en changer : la base remplace alors le compte et l'écriture, et
  // rejouer le même compte réécrit une écriture qui ne le suivrait plus.
  function choixDeCompteDeBilan(): ReactNode {
    return (
      <>
        {refusDuMouvementSurBilan && <p className="fiche-mouvement-alerte">{refusDuMouvementSurBilan}</p>}
        {noteDeLaCaisse()}
        <div className="fiche-mouvement-boutons">
          {comptesProposes.filter((c) => !(caisseMuette && ligne.montant > 0 && c.compte === plan.caisse)).map((c) => (
            <button
              key={c.compte}
              type="button"
              className="btn btn-outline btn-sm"
              title={c.aide}
              disabled={occupe || !!refusDuCompteDeBilan(c.compte)}
              onClick={() => onEcrireCompteBilan(c.compte)}
            >
              {c.libelle} ({c.compte})
            </button>
          ))}
          {!autreCompteDeplie && (
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setAutreCompteDeplie(true)}>
              Autre compte de bilan…
            </button>
          )}
        </div>
        {autreCompteDeplie && (
          <div className="field">
            <label htmlFor={`compte-bilan-${ligne.id}`}>Autre compte de bilan (classe 1 à 5)</label>
            <div className="fiche-mouvement-choix">
              <input
                id={`compte-bilan-${ligne.id}`}
                type="text"
                inputMode="numeric"
                autoComplete="off"
                placeholder="ex. 274100"
                value={compteSaisi}
                onChange={(e) => setCompteSaisi(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-outline"
                disabled={!saisieCompte.compte || !!refusSaisie || !!refusDuMouvementSurBilan || occupe}
                onClick={() => saisieCompte.compte && onEcrireCompteBilan(saisieCompte.compte)}
              >
                Écrire sur ce compte
              </button>
            </div>
            {refusSaisie && <p className="fiche-mouvement-alerte">{refusSaisie}</p>}
            {saisieCompte.compte && !refusSaisie && avisDuCompteHorsDuPlan(saisieCompte.compte) && <p className="fiche-mouvement-note">{avisDuCompteHorsDuPlan(saisieCompte.compte)}</p>}
            {saisieCompte.compte && !refusSaisie && (
              <p className="fiche-mouvement-note">
                Compte {saisieCompte.compte}{libelleSaisi ? ` — ${libelleSaisi}` : ''}, face à la banque.
              </p>
            )}
          </div>
        )}
      </>
    )
  }

  // Les déclarations de TVA au choix et leur bouton. Rendu sur un mouvement à traiter et, replié, sur un mouvement déjà
  // rapproché d'une déclaration — pour le rapprocher d'une autre : la base remplace alors le lien et l'écriture.
  function choixDeDeclarationTva(verbe: string): ReactNode {
    return (
      <>
        {declarationsAuChoix.length === 0 ? (
          <p className="fiche-mouvement-note">
            {encaissement
              ? 'Aucune déclaration enregistrée avant ce mouvement n’a demandé le remboursement d’un crédit de TVA (ligne 26).'
              : 'Aucune déclaration enregistrée avant ce mouvement n’a de TVA à payer.'}
          </p>
        ) : (
          <div className="field">
            <label htmlFor={`rapprocher-declaration-${ligne.id}`}>Déclaration de TVA</label>
            <div className="fiche-mouvement-choix">
              <select
                id={`rapprocher-declaration-${ligne.id}`}
                value={declarationChoisie}
                onChange={(e) => setDeclarationChoisie(e.target.value)}
              >
                <option value="">— Choisir —</option>
                {declarationsAuChoix.map((d) => (
                  <option key={d.id} value={d.id}>{libelleDeclarationTva(d)}</option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-outline"
                disabled={!declarationCible || !!refusDeclarationChoisie || occupe}
                onClick={() => onRapprocherDeclarationTva(declarationChoisie)}
              >
                {verbe}
              </button>
            </div>
            {refusDeclarationChoisie && <p className="fiche-mouvement-alerte">{refusDeclarationChoisie}</p>}
          </div>
        )}
        {releveIncomplet && (
          <p className="fiche-mouvement-note">
            Le relevé n’a pas pu être lu en entier : ce que chaque déclaration a déjà reçu n’est pas connu, et aucune n’est
            proposée. Rechargez la page.
          </p>
        )}
        {declarationsTvaIncompletes && <NoteDeclarationsIncompletes />}
      </>
    )
  }

  // Les gestes d'un débit d'un dossier aux ventes facturées (étape VF5d), rendus à une seule place : en tête quand ils
  // sont les seuls du mouvement (réservé, classé), après les propositions quand le débit est libre (DEMO2-Q6 (A)) — dans
  // le bloc d'un mouvement libre, qui ne se monte que si `libre` : hors de lui, ils restent en tête.
  const debitLibreAuxContrePassations = gestesDuDebit.etat === 'libre' && libre
  const gestesDuDebitVue = (
    <GestesDuDebitVue
      key={`debit-${gestesDuDebit.etat}`}
      gestes={gestesDuDebit}
      occupe={occupe}
      onClasser={onClasserParEncaissements}
      onRetirer={onRetirerClassementParEncaissements}
      onRattacher={onRattacherEncaissement}
      onContrePasser={onContrePasserEncaissement}
    />
  )

  let principal: ReactNode = null
  if (fige) {
    // Rien à proposer : annuler, reclasser ou rapprocher, la base refuse tout (voir `figeePar`).
  } else if (proposeeParLEncaissement) {
    // L'exemplaire que l'encaissement propose (étape C6) s'associe dans sa section, en tête : aucun autre geste principal.
  } else if (pieceEtEcheance) {
    // Une pièce et une échéance conviennent aussi bien (RAPP2-Q1) : chacune s'associe dans sa section, aucune n'est promue.
  } else if (piecesCandidates.length === 1) {
    principal = (
      <button
        type="button" className="btn btn-primary" disabled={occupe || piecesRetenues}
        title={motifDesPiecesRetenues ?? undefined} onClick={() => onRapprocher(piecesCandidates[0].id)}
      >
        Associer cette pièce
      </button>
    )
  } else if (echeancesCandidates.length === 1) {
    principal = (
      <button
        type="button"
        className="btn btn-primary"
        disabled={occupe || !!refusEcheance(echeancesCandidates[0])}
        onClick={() => onRapprocherCotisation(echeancesCandidates[0].id)}
      >
        Associer cette échéance
      </button>
    )
  } else if (declarationTvaProposee) {
    principal = (
      <button
        type="button"
        className="btn btn-primary"
        disabled={occupe || !!refusPaiementTva(ligne, declarationTvaProposee)}
        onClick={() => onRapprocherDeclarationTva(declarationTvaProposee.id)}
      >
        Rapprocher de cette déclaration
      </button>
    )
  } else if (recurrent) {
    principal = (
      <button
        type="button"
        className="btn btn-primary"
        disabled={occupe}
        onClick={recurrent.action === 'virement_personnel' ? onVirementPersonnel : onIgnorer}
      >
        {recurrent.action === 'virement_personnel' ? 'Mouvement personnel' : GESTE_NE_PAS_COMPTABILISER}, comme les {recurrent.occurrences} précédents
      </button>
    )
  } else if (rapprocheEmprunt) {
    // Par la base : l'écriture de l'échéance part avec son rapprochement (`retirer_echeance_emprunt`).
    principal = (
      <button type="button" className="btn btn-outline" disabled={occupe} onClick={onRetirerEmprunt}>
        Annuler le rapprochement
      </button>
    )
  } else if (regleEnGroupe) {
    // Par la base : les parts et les écritures du mouvement partent avec le règlement (`retirer_reglement_groupe`).
    // Suspendu sur une lecture partielle des parts : les pièces qu'il réglait retournent à la date de leur
    // facture, et celles qu'on n'a pas lues n'y retourneraient pas.
    principal = (
      <button type="button" className="btn btn-outline" disabled={occupe || !!reglementsIncomplets} onClick={onRetirerReglementGroupe}>
        Annuler le règlement groupé
      </button>
    )
  } else if (ventile) {
    // Par la base : les parts et l'écriture partent avec la ventilation (`retirer_ventilation_mouvement_bancaire`).
    // Une remise à « à traiter » par une simple mise à jour, la contrainte `lignes_bancaires_ventilation_rapprochee`
    // la refuserait de toute façon.
    principal = (
      <button type="button" className="btn btn-outline" disabled={occupe} onClick={onRetirerVentilation}>
        Annuler la ventilation
      </button>
    )
  } else if (affecte) {
    // Par la base, jamais par une remise à « à traiter » : l'écriture du mouvement part avec son
    // affectation, dans la même transaction (`retirer_affectation_mouvement_bancaire`).
    principal = (
      <button type="button" className="btn btn-outline" disabled={occupe} onClick={onRetirerAffectation}>
        Annuler l’affectation
      </button>
    )
  } else if (surCompteDeBilan) {
    // Par la base : l'écriture part avec le compte (`retirer_mouvement_compte_bilan`). Une simple remise à « à traiter »,
    // la contrainte `lignes_bancaires_compte_bilan_rapproche` la refuserait de toute façon.
    principal = (
      <button type="button" className="btn btn-outline" disabled={occupe || !!refusDeLaCaisse(null)} onClick={onRetirerCompteBilan}>
        Remettre à traiter
      </button>
    )
  } else if (paieUneDeclaration) {
    // Par la base : l'écriture part avec le lien (`retirer_rapprochement_declaration_tva`). Une simple remise à « à
    // traiter », la contrainte `lignes_bancaires_declaration_tva_rapprochee` la refuserait de toute façon.
    principal = (
      <button type="button" className="btn btn-outline" disabled={occupe} onClick={onRetirerDeclarationTva}>
        Annuler le rapprochement
      </button>
    )
  } else if (ligne.statut === 'rapprochee') {
    principal = (
      <button type="button" className="btn btn-outline" disabled={occupe} onClick={onRemettreATraiter}>
        Annuler le rapprochement
      </button>
    )
  } else if (ligne.statut === 'ignoree') {
    principal = (
      <button type="button" className="btn btn-outline" disabled={occupe} onClick={onRemettreATraiter}>
        Remettre à traiter
      </button>
    )
  }

  return (
    <div className="fiche-mouvement" ref={conteneurDuFocus} data-focus-apres-geste-conteneur="">
      {/* Pas de sous-titre : le libellé ouvre le corps, en entier — un libellé bancaire est souvent
          long, et l'en-tête le couperait. Répété juste au-dessus, il se lisait deux fois. */}
      <EntetePanneau
        titre={navigation.position}
        actions={(
          <>
            <button
              type="button"
              className="panneau-bouton-icone"
              onClick={navigation.precedent ?? undefined}
              disabled={!navigation.precedent}
              aria-label="Mouvement précédent"
              title="Mouvement précédent"
            >
              <IconPrecedent width={18} height={18} />
            </button>
            <button
              type="button"
              className="panneau-bouton-icone"
              onClick={navigation.suivant ?? undefined}
              disabled={!navigation.suivant}
              aria-label="Mouvement suivant"
              title="Mouvement suivant"
            >
              <IconChevron width={18} height={18} />
            </button>
          </>
        )}
        onFermer={onFermer}
      />

      <div className="fiche-mouvement-corps">
        <p className="fiche-mouvement-libelle">{libelle}</p>
        <div className="fiche-mouvement-tuiles">
          <div className="fiche-mouvement-tuile"><span>Date</span><strong>{formatDate(ligne.date)}</strong></div>
          <div className="fiche-mouvement-tuile"><span>Montant</span><strong>{formatMoney(ligne.montant)}</strong></div>
          {compteBancaire.etat === 'compte' && (
            <div className="fiche-mouvement-tuile"><span>Compte bancaire</span><strong>{compteBancaire.libelle}</strong></div>
          )}
        </div>
        {compteBancaire.etat === 'illisible' && (
          <p className="fiche-mouvement-note" role="status">
            Les comptes bancaires du dossier n’ont pas été lus en entier ({compteBancaire.motif}) : le compte de ce mouvement ne se
            dit pas, et aucun virement entre comptes ne se propose.
          </p>
        )}
        {refusDeLaBanque !== null && compteBancaire.etat !== 'illisible' && (
          <p className="fiche-mouvement-note" role="status">{refusDeLaBanque}</p>
        )}

        <div className="fiche-mouvement-etat">
          {ligne.prelevement_personnel && <span className="badge badge-neutral">Mouvement personnel</span>}
          {/* Une pastille verte sur un mouvement qui ne désigne plus rien serait une affirmation fausse,
              indiscernable d'un vrai rapprochement — voir `mouvementRapprocheSansObjet`. */}
          {!ligne.prelevement_personnel && sansObjet && <span className="badge badge-danger">Rapproché sans justificatif</span>}
          {!ligne.prelevement_personnel && affecte && (
            <span className="badge badge-ok">Affecté{categorieAffectee ? ` à « ${categorieAffectee.libelle} »` : ''}</span>
          )}
          {rapprocheEmprunt && (
            <span className="badge badge-ok">
              {deblocage ? 'Déblocage d’emprunt' : `Échéance n° ${ligne.emprunt_echeance}`}{empruntLie ? ` — ${empruntLie.nom}` : ''}
            </span>
          )}
          {ventile && (
            <span className="badge badge-ok">
              {ventilations.length >= 2 ? `Ventilé sur ${ventilations.length} comptes` : 'Ventilé'}
            </span>
          )}
          {regleEnGroupe && (
            <span className="badge badge-ok">
              {!reglementsIncomplets && reglements.length >= 2 ? `Règle ${reglements.length} pièces` : 'Règle plusieurs pièces'}
            </span>
          )}
          {surCompteDeBilan && <span className="badge badge-ok">Écrit au {ligne.compte_bilan}</span>}
          {paieUneDeclaration && (
            <span className="badge badge-ok">
              {encaissement ? 'Remboursement de TVA' : 'Paiement de TVA'}
              {suiviPaye ? ` — ${libellePeriode(suiviPaye.declaration.periode_debut, suiviPaye.declaration.periode_fin)}` : ''}
            </span>
          )}
          {pastilleVente && (
            <span className={`badge ${pastilleVente.ton === 'ok' ? 'badge-ok' : 'badge-warning'}`} title={pastilleVente.titre ?? undefined}>
              {pastilleVente.texte}
            </span>
          )}
          {!pastilleVente && ligne.encaissements_de_factures && <span className="badge badge-ok">{PASTILLE_CLASSE}</span>}
          {!ligne.prelevement_personnel && ligne.statut === 'rapprochee' && !sansObjet && !affecte && !rapprocheEmprunt && !ventile && !regleEnGroupe && !surCompteDeBilan && !paieUneDeclaration && !ligne.encaissements_de_factures && <span className="badge badge-ok">Rapproché</span>}
          {pastillesPaiement.map((texte) => <span key={texte} className="badge badge-danger">{texte}</span>)}
          {!ligne.prelevement_personnel && aTraiter && venteDuMouvementPorte?.etat !== 'reserve' && <span className="badge badge-warning">Non rapproché</span>}
          {!ligne.prelevement_personnel && ligne.statut === 'ignoree' && <span className="badge badge-neutral">Ignoré</span>}
        </div>

        {figeePar && (
          <p className="fiche-mouvement-note">
            {figeePar} : ce mouvement ne se rapproche, ne se classe et ne se modifie plus. Une erreur trouvée après la
            validation se corrige sur l’exercice suivant.
          </p>
        )}

        {venteDuMouvementPorte && <CarteDeLaVente vente={venteDuMouvementPorte} acces={accesDuReleve} />}
        <AssociationDansLaFiche
          fiche={assuranceMaladie.fiche} occupe={occupe || assuranceMaladie.occupe} erreur={assuranceMaladie.erreur}
          onAssocier={assuranceMaladie.onAssocier} onDefaire={assuranceMaladie.onDefaire}
        />
        {venteDuMouvement.etat === 'retenu' && (
          <p className="fiche-mouvement-note" role="status">{venteDuMouvement.note}</p>
        )}

        {/* EN TÊTE (étape C6) : l'encaissement d'une facture d'avant la bascule qui cite ce crédit propose l'exemplaire de
            sa facture, sous ce qui a été saisi et quand ; « Associer » est le rapprochement d'hier, sous le verrou de
            l'onglet. Rien sur des ventes facturées qui ne sont pas lues en entier (le module rend null). */}
        {/* LE VIREMENT ENTRE COMPTES (lot MCB3, MCB-Q3) : en tête, sur un mouvement encore à traiter et que rien ne fige. */}
        {compteBancaire.etat === 'compte' && compteBancaire.candidats.length > 0 && aTraiter && !fige && (
          <section className="fiche-mouvement-section">
            <h3>
              {compteBancaire.candidats.some((c) => c.propose) ? 'Virement entre comptes proposé'
                : `${compteBancaire.candidats.length} mouvements en face, sur un autre compte`}
            </h3>
            <p className="fiche-mouvement-note">
              Un mouvement du montant opposé, sur un autre compte bancaire du dossier, à {JOURS_EN_FACE} jours au plus : ce
              mouvement est peut-être un virement entre deux comptes du professionnel. Confirmé, chacun s’écrit au compte des
              virements internes ({plan.virements_internes}) face à la banque, qui revient à zéro — ni charge ni recette, la 2035
              ne le voit pas. Aucun lot ne le prend tant qu’il n’est pas confirmé.
              {compteBancaire.candidats.length > 1 && !compteBancaire.candidats.some((c) => c.propose)
                && ' Plusieurs conviennent : aucun n’est proposé, choisissez celui qui est l’autre moitié du virement.'}
            </p>
            {compteBancaire.candidats.map((c) => (
              <div key={c.ligneId} className="fiche-mouvement-boutons">
                <p className="fiche-mouvement-note">
                  {formatDate(c.date)} — {formatMoney(c.montant)} — « {c.compte} »
                  {c.dejaAuCompte && ' — déjà écrit au compte des virements internes : il ne reste que ce mouvement-ci'}
                </p>
                <button
                  type="button"
                  className={c.propose ? 'btn btn-primary btn-sm' : 'btn btn-outline btn-sm'}
                  disabled={occupe}
                  aria-label={`Virement entre comptes avec le mouvement du ${formatDate(c.date)}`}
                  onClick={() => onConfirmerVirementInterne(c.ligneId)}
                >
                  {c.dejaAuCompte ? `Écrire ce mouvement au ${plan.virements_internes}` : `Écrire les deux au ${plan.virements_internes}`}
                </button>
              </div>
            ))}
          </section>
        )}

        {rapprochementPropose && (
          <RapprochementProposeVue
            ligne={ligne}
            propose={rapprochementPropose}
            contexte={contexteDeLaProposition}
            aTraiter={aTraiter && !fige && libre && !piecesRetenues}
            occupe={occupe}
            onAssocier={onRapprocher}
          />
        )}

        {/* EN TÊTE : ce que le client a proposé pour ce mouvement, avant ce que le rapprochement propose de lui-même. Sur un
            mouvement que ses ventes facturées portent, ou qu'on ne sait pas juger, sa pièce ne s'associe pas. */}
        <PropositionsDuClient
          ligne={ligne}
          envois={envoisDuClient}
          acces={accesDuReleve.acces}
          contexte={contexteDeLaProposition}
          aTraiter={aTraiter && !fige && libre && !piecesRetenues}
          occupe={occupe}
          onAssocier={onRapprocher}
          onEcarter={onEcarterProposition}
        />

        <GestesDeLaVente
          key={gestesDeVente.etat}
          gestes={gestesDeVente}
          occupe={occupe}
          onClasser={onClasserParEncaissements}
          onRetirer={onRetirerClassementParEncaissements}
          onRattacher={onRattacherEncaissement}
          onEnregistrer={onEnregistrerEncaissement}
        />
        {/* Un débit RÉSERVÉ ou CLASSÉ par ses contre-passations n'offre que ses gestes à lui : ici, en tête. Un débit LIBRE
            (DEMO2-Q6 (A)) les offre plus bas, après ce que le rapprochement propose : la pièce proposée d'une dépense ne
            descend plus sous la liste de tous les encaissements contre-passables. */}
        {!debitLibreAuxContrePassations && gestesDuDebitVue}

        {libre && (<>
        {/* À côté de l'exemplaire que l'encaissement propose (étape C6) : les autres pièces qui conviennent au relevé, aucune
            promue — une seule à égalité avec lui ne devient pas « la » pièce proposée. */}
        {proposeeParLEncaissement && piecesCandidatesAffichees.length > 0 && (
          <section className="fiche-mouvement-section">
            <h3>{piecesCandidatesAffichees.length === 1 ? 'Une autre pièce convient au relevé' : `${piecesCandidatesAffichees.length} autres pièces conviennent au relevé`}</h3>
            <p className="fiche-mouvement-note">
              Même montant, dates proches que ce mouvement, comme l’exemplaire proposé plus haut : ouvrez les justificatifs
              avant de choisir.
            </p>
            {piecesCandidatesAffichees.map((p) => (
              <CartePiece
                key={p.id}
                piece={p}
                signaux={signauxPiece(p, ligne)} ligne={ligne}
                action={(
                  <button type="button" className="btn btn-outline btn-sm" disabled={occupe || piecesRetenues} onClick={() => onRapprocher(p.id)}>
                    Associer celle-ci
                  </button>
                )}
              />
            ))}
          </section>
        )}
        {pieceEtEcheance && (
          <section className="fiche-mouvement-section" data-egalite="piece-et-echeance">
            <h3>
              {`${accorder(piecesCandidates.length, 'pièce')} et ${accorder(echeancesFaceAuxPieces.length, 'échéance')} de cotisation conviennent aussi bien`}
            </h3>
            <p className="fiche-mouvement-note">
              Même montant, dates proches : l’avis d’appel déposé en pièce et l’échéance saisie dans Cotisations sont peut-être
              le même paiement. Ouvrez le justificatif et l’échéance avant de choisir : aucun des deux n’est proposé avant
              l’autre.
            </p>
            {piecesCandidates.map((p) => (
              <CartePiece
                key={p.id}
                piece={p}
                signaux={signauxPiece(p, ligne)} ligne={ligne}
                action={(
                  <button type="button" className="btn btn-outline btn-sm" disabled={occupe || piecesRetenues} onClick={() => onRapprocher(p.id)}>
                    Associer cette pièce
                  </button>
                )}
              />
            ))}
            {echeancesFaceAuxPieces.map((c) => (
              <Fragment key={c.id}>
              <CarteCotisation
                cotisation={c}
                signaux={signauxCotisation(c, ligne)}
                action={(
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={occupe || !!refusEcheance(c)}
                    title={refusEcheance(c) ?? undefined}
                    onClick={() => onRapprocherCotisation(c.id)}
                  >
                    Associer cette échéance
                  </button>
                )}
              />
              {refusEcheance(c) && <p className="fiche-mouvement-alerte">{refusEcheance(c)}</p>}
              {avisDExerciceDit(c)}
              </Fragment>
            ))}
          </section>
        )}
        {!proposeeParLEncaissement && !pieceEtEcheance && piecesCandidates.length === 1 && (
          <section className="fiche-mouvement-section">
            <h3>Pièce proposée</h3>
            <CartePiece piece={piecesCandidates[0]} signaux={signauxPiece(piecesCandidates[0], ligne)} ligne={ligne} />
          </section>
        )}
        {!proposeeParLEncaissement && !pieceEtEcheance && piecesCandidates.length > 1 && (
          <section className="fiche-mouvement-section">
            <h3>{piecesCandidates.length} pièces conviennent aussi bien</h3>
            <p className="fiche-mouvement-note">
              Même montant, dates proches : ouvrez les justificatifs avant de choisir. C’est pour cette
              raison que le rapprochement automatique laisse ce mouvement de côté.
            </p>
            {piecesCandidates.map((p) => (
              <CartePiece
                key={p.id}
                piece={p}
                signaux={signauxPiece(p, ligne)} ligne={ligne}
                action={(
                  <button type="button" className="btn btn-outline btn-sm" disabled={occupe || piecesRetenues} onClick={() => onRapprocher(p.id)}>
                    Associer celle-ci
                  </button>
                )}
              />
            ))}
          </section>
        )}
        {rejets.length > 0 && (
          <section className="fiche-mouvement-section">
            <h3>{rejetEnTete ? 'Paiement rejeté proposé' : 'Le rejet d’un paiement'}</h3>
            <p className="fiche-mouvement-note">
              {ligne.montant > 0
                ? 'Ce crédit défait peut-être un paiement du même montant, déjà rapproché d’une pièce — un prélèvement que la banque a rejeté, '
                  + 'puis présentera de nouveau. Rapproché d’elle, il la rend à régler, et la reprise se rapproche ensuite de la même pièce.'
                : 'Ce débit défait peut-être un encaissement du même montant, déjà rapproché d’une pièce — un chèque impayé, un virement rendu. '
                  + 'Rapproché d’elle, il la rend à encaisser, et le nouvel encaissement se rapproche ensuite de la même pièce.'}
            </p>
            {rejetEnTete && (
              <>
                <CartePiece piece={rejetEnTete.piece} signaux={signauxDuRejet(rejetEnTete, ligne)} />
                <ul className="fiche-mouvement-note">
                  {effetDuRejet(rejetEnTete.piece).map((phrase) => <li key={phrase}>{phrase}</li>)}
                </ul>
                <button
                  type="button" className="btn btn-primary" disabled={occupe || piecesRetenues}
                  onClick={() => onRapprocher(rejetEnTete.piece.id)}
                >
                  Associer comme son rejet
                </button>
              </>
            )}
            {!rejetEnTete && rejetsSignales > 1 && (
              <p className="fiche-mouvement-note">
                {rejetsSignales} pièces ont un paiement de ce montant dans les huit semaines avant ce mouvement : aucune n’est
                proposée.
                Ouvrez les justificatifs avant de choisir.
              </p>
            )}
            {(!rejetEnTete || rejets.length > 1) && (
              <div className="field">
                <label htmlFor="associer-rejet">Pièce dont ce mouvement défait un paiement</label>
                <div className="fiche-mouvement-choix">
                  <select id="associer-rejet" value={rejetChoisi} onChange={(e) => setRejetChoisi(e.target.value)}>
                    <option value="">— Choisir —</option>
                    {rejets.map((r) => (
                      <option key={r.piece.id} value={r.piece.id}>
                        {formatDate(r.piece.date_piece)} — {r.piece.tiers ?? '—'} — {formatMoney(r.piece.montant_ttc)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button" className="btn btn-outline" disabled={!rejetAuChoix || occupe || piecesRetenues}
                    onClick={() => onRapprocher(rejetChoisi)}
                  >
                    Associer
                  </button>
                </div>
                {rejetAuChoix && (
                  <ul className="fiche-mouvement-note">
                    {effetDuRejet(rejetAuChoix.piece).map((phrase) => <li key={phrase}>{phrase}</li>)}
                  </ul>
                )}
              </div>
            )}
          </section>
        )}
        {echeancesCandidates.length === 1 && (
          <section className="fiche-mouvement-section">
            <h3>Échéance proposée</h3>
            <CarteCotisation cotisation={echeancesCandidates[0]} signaux={signauxCotisation(echeancesCandidates[0], ligne)} />
            {refusEcheance(echeancesCandidates[0]) && <p className="fiche-mouvement-alerte">{refusEcheance(echeancesCandidates[0])}</p>}
            {avisDExerciceDit(echeancesCandidates[0])}
          </section>
        )}
        {echeancesCandidates.length > 1 && (
          <section className="fiche-mouvement-section">
            <h3>{echeancesCandidates.length} échéances conviennent aussi bien</h3>
            {echeancesCandidates.map((c) => (
              <Fragment key={c.id}>
              <CarteCotisation
                cotisation={c}
                signaux={signauxCotisation(c, ligne)}
                action={(
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={occupe || !!refusEcheance(c)}
                    title={refusEcheance(c) ?? undefined}
                    onClick={() => onRapprocherCotisation(c.id)}
                  >
                    Associer celle-ci
                  </button>
                )}
              />
              {avisDExerciceDit(c)}
              </Fragment>
            ))}
          </section>
        )}
        {recurrent && (
          <section className="fiche-mouvement-section">
            <h3>Mouvement récurrent</h3>
            {/* Au pluriel sans détour : une récurrence n'est proposée qu'à partir de deux occurrences
                passées (voir `suggestionRecurrente`, BanqueTab). */}
            <p className="fiche-mouvement-note">
              Même montant, à trois jours près dans le mois, que {recurrent.occurrences} mouvements déjà
              {recurrent.action === 'virement_personnel' ? ' classés en mouvement personnel.' : ' ignorés.'}
            </p>
          </section>
        )}
        {plausible && (
          <section className="fiche-mouvement-section">
            <h3>{plausible.echeance ? 'Échéance d’emprunt proposée' : 'Déblocage d’emprunt proposé'}</h3>
            <p className="fiche-mouvement-note">
              {plausible.echeance
                ? `Ce paiement ressemble à l’échéance n° ${plausible.echeance.numero} de « ${plausible.emprunt.nom} » : le capital va au compte ${plan.emprunt}, les intérêts au ${plan.interets_emprunt}, l’assurance au ${plan.assurance_emprunt}. Vérifiez le découpage avant de rapprocher.`
                : `Cet encaissement ressemble au déblocage de « ${plausible.emprunt.nom} ».`}
            </p>
            <FormulaireEmprunt
              ligne={ligne} plan={plan} emprunts={emprunts} lignes={lignes} plausible={plausible} occupe={occupe}
              verbe={plausible.echeance ? 'Rapprocher de cette échéance' : 'Rapprocher du déblocage'}
              onRapprocherEmprunt={onRapprocherEmprunt}
            />
            {empruntsIncomplets && <NoteEmpruntsIncomplets />}
          </section>
        )}
        {declarationTvaProposee && (
          <section className="fiche-mouvement-section">
            <h3>{encaissement ? 'Remboursement de TVA proposé' : 'Paiement de TVA proposé'}</h3>
            <CarteDeclarationTva
              declaration={declarationTvaProposee}
              suivi={suivisTva.find((x) => x.declaration.id === declarationTvaProposee.id) ?? null}
              encaissement={encaissement}
              signaux={signauxDeclarationTva(declarationTvaProposee, ligne)}
            />
            {refusPaiementTva(ligne, declarationTvaProposee) && (
              <p className="fiche-mouvement-alerte">{refusPaiementTva(ligne, declarationTvaProposee)}</p>
            )}
            <p className="fiche-mouvement-note">{noteEcritureTva}</p>
          </section>
        )}
        {declarationsExactes.length > 1 && (
          <section className="fiche-mouvement-section">
            <h3>{declarationsExactes.length} déclarations de TVA conviennent aussi bien</h3>
            <p className="fiche-mouvement-note">
              Ce mouvement règle exactement le reste de chacune : choisissez celle qu’il paie, d’après son libellé ou l’avis
              de prélèvement.
            </p>
            {declarationsExactes.map((d) => (
              <CarteDeclarationTva
                key={d.id}
                declaration={d}
                suivi={suivisTva.find((x) => x.declaration.id === d.id) ?? null}
                encaissement={encaissement}
                signaux={signauxDeclarationTva(d, ligne)}
                action={(
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={occupe || !!refusPaiementTva(ligne, d)}
                    title={refusPaiementTva(ligne, d) ?? undefined}
                    onClick={() => onRapprocherDeclarationTva(d.id)}
                  >
                    Rapprocher de celle-ci
                  </button>
                )}
              />
            ))}
          </section>
        )}
        {aTraiter && !unePropositionExiste && !recurrent && !plausible && declarationsExactes.length === 0 && (
          <p className="fiche-mouvement-vide">Aucune pièce proposée pour ce mouvement.</p>
        )}
        {figeeDeMemeMontant && (
          <p className="fiche-mouvement-note">
            {`${nomDeLaPiece(figeeDeMemeMontant)} (${formatDate(figeeDeMemeMontant.date_piece)}, ${formatMoney(figeeDeMemeMontant.montant_ttc)}), du même montant, porte une écriture d’un exercice validé : elle ne se rapproche plus d’aucun mouvement.`}
          </p>
        )}

        {noteRembourseePeutEtre && (
          <div className="fiche-mouvement-note" role="note">
            <p>{phraseDuRemboursementDUneNote(noteRembourseePeutEtre)}</p>
            <button type="button" className="btn btn-primary btn-sm" disabled={occupe} onClick={onVirementPersonnel}>
              Classer en mouvement personnel
            </button>
          </div>
        )}

        {aTraiter && piecesRetenues && (
          <p className="fiche-mouvement-note" role="status">
            {phraseDesPiecesRetenues}, et l’associer la paierait une seconde fois. Aucune pièce ne s’associe d’ici, ni ne se
            règle en groupe ; une échéance de cotisation, si. Rechargez la page.
          </p>
        )}
        {/* La contre-passation d'un encaissement, sur un débit libre (DEMO2-Q6 (A)) : après les propositions, avant les
            choix à la main. */}
        {debitLibreAuxContrePassations && gestesDuDebitVue}
        {aTraiter && (
          <section className="fiche-mouvement-section">
            <h3>{unePropositionExiste ? 'Choisir une autre pièce' : 'Choisir une pièce'}</h3>
            {piecesAuChoix.length > 0 && (
              <div className="field">
                <label htmlFor="associer-piece">Pièce</label>
                <div className="fiche-mouvement-choix">
                  <select id="associer-piece" value={pieceChoisie} onChange={(e) => setPieceChoisie(e.target.value)}>
                    <option value="">— Choisir —</option>
                    {piecesAuChoix.map((p) => {
                      const reste = restesARegler.get(p.id)
                      return (
                        <option key={p.id} value={p.id}>
                          {formatDate(p.date_piece)} — {p.tiers ?? '—'} — {reste != null
                            ? `reste ${formatMoney(reste)} sur ${formatMoney(p.montant_ttc)}`
                            : formatMoney(p.montant_ttc)}
                        </option>
                      )
                    })}
                  </select>
                  <button
                    type="button"
                    className="btn btn-outline"
                    disabled={!pieceChoisie || occupe || !!refusPieceChoisie || piecesRetenues}
                    onClick={() => onRapprocher(pieceChoisie)}
                  >
                    Associer
                  </button>
                </div>
                {refusPieceChoisie && <p className="fiche-mouvement-alerte">{refusPieceChoisie}</p>}
                {sensDeLaPieceChoisie && !refusPieceChoisie && (
                  <p className="fiche-mouvement-alerte">
                    {sensDeLaPieceChoisie}. Associée, elle ferait de ce mouvement {ligne.montant > 0
                      ? 'le paiement d’une dépense : ce crédit ne compterait plus dans les recettes'
                      : 'l’encaissement d’une vente : ce débit ne compterait plus dans les dépenses'}.
                  </p>
                )}
                {pieceChoisieAuChoix && !refusPieceChoisie && alignementRetenuParLaPart(pieceChoisieAuChoix, ligne) && (
                  <p className="fiche-mouvement-note" data-note="part-qui-garde-le-ttc">{AVIS_DE_LA_PART_QUI_GARDE_LE_TTC}</p>
                )}
                {pieceChoisieDejaPayee && !refusPieceChoisie && !repriseChoisie && (
                  <p className="fiche-mouvement-note">
                    Cette pièce est déjà payée en partie : ce mouvement en règle le reste.
                  </p>
                )}
                {repriseChoisie && !refusPieceChoisie && (
                  <div className="fiche-mouvement-note" role="status">
                    <p>Le paiement de cette pièce a été rejeté : ce mouvement en est la reprise.</p>
                    {effetDeLaReprise.map((phrase) => <p key={phrase}>{phrase}</p>)}
                  </div>
                )}
              </div>
            )}
            {cotisationsAuChoix.length > 0 && (
              <div className="field">
                <label htmlFor="associer-cotisation">Échéance de cotisation</label>
                <div className="fiche-mouvement-choix">
                  <select id="associer-cotisation" value={cotisationChoisie} onChange={(e) => setCotisationChoisie(e.target.value)}>
                    <option value="">— Choisir —</option>
                    {cotisationsAuChoix.map((c) => (
                      <option key={c.id} value={c.id}>
                        {formatDate(c.echeance)} — {formatMoney(c.montant_verse ?? c.montant_appele)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-outline"
                    disabled={!cotisationChoisie || occupe || !!refusChoix}
                    onClick={() => onRapprocherCotisation(cotisationChoisie)}
                  >
                    Associer
                  </button>
                </div>
                {refusChoix && <p className="fiche-mouvement-alerte">{refusChoix}</p>}
                {echeanceChoisie && avisDExerciceDit(echeanceChoisie)}
              </div>
            )}
            {phraseEcheancesEcartees && <p className="fiche-mouvement-note" data-note="echeances-ecartees">{phraseEcheancesEcartees}</p>}
            {aucuneReference && (
              <p className="fiche-mouvement-note">
                Aucune pièce ni échéance de cotisation enregistrée dans ce dossier pour l’instant — déposez
                et validez d’abord le justificatif correspondant (Justificatifs), ou déclarez l’échéance
                (Cotisations).
              </p>
            )}
            {toutDejaRapproche && (
              <p className="fiche-mouvement-note">
                {figeesSansPaiement
                  ? 'Les pièces et échéances de ce dossier sont déjà rapprochées d’un autre mouvement, ou figées par un ' +
                    'exercice validé — si aucune ne correspond en réalité, vérifiez un éventuel rapprochement fait par erreur ailleurs.'
                  : 'Toutes les pièces et échéances de ce dossier sont déjà rapprochées d’un autre mouvement — si aucune ne ' +
                    'correspond en réalité, vérifiez un éventuel rapprochement fait par erreur ailleurs.'}
              </p>
            )}
          </section>
        )}

        {tvaOfferte && (
          <section className="fiche-mouvement-section">
            <h3>{encaissement ? 'Remboursement de TVA' : 'Paiement de TVA'}</h3>
            {declarationsExactes.length === 0 && <p className="fiche-mouvement-note">{noteEcritureTva}</p>}
            {choixDeDeclarationTva('Rapprocher')}
          </section>
        )}

        {aTraiter && ligne.montant !== 0 && (
          <section className="fiche-mouvement-section">
            <h3>Plusieurs pièces</h3>
            {reglementDeplie ? (
              <FormulaireReglementGroupe
                ligne={ligne} pieces={piecesReglables} paiements={paiements} partsExistantes={[]}
                suspension={suspensionDuReglement}
                exemplairesDesSources={exemplairesDesSources.raisons}
                occupe={occupe} verbe="Régler ces pièces" onRegler={onReglerEnGroupe}
              />
            ) : (
              <>
                <p className="fiche-mouvement-note">
                  Un virement qui solde plusieurs factures — ou un règlement client qui en paie plusieurs, un avoir
                  déduit d’un paiement — se répartit entre elles : une part par pièce, et leur somme est le mouvement.
                </p>
                <div className="fiche-mouvement-boutons">
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setReglementDeplie(true)}>
                    Régler plusieurs pièces…
                  </button>
                </div>
              </>
            )}
          </section>
        )}

        {aTraiter && (
          <section className="fiche-mouvement-section">
            <h3>Sans justificatif</h3>
            <p className="fiche-mouvement-note">
              Un mouvement qui n’aura pas de facture — des frais bancaires, un encaissement de
              l’assurance maladie — s’affecte à une catégorie : il est écrit au brouillon sur son compte,
              et compté dans la 2035 à la date du mouvement.
            </p>
            {justificatifAttendu && (
              <p className="fiche-mouvement-alerte">
                {justificatifAttendu} Avant d’affecter, vérifiez que ce n’est pas ce paiement : affecté, il
                compterait dans la 2035 à côté de sa pièce.
              </p>
            )}
            {plausible && (
              <p className="fiche-mouvement-alerte">
                {plausible.echeance
                  ? 'Ce paiement ressemble à une échéance d’emprunt (ci-dessus) : affecté à une catégorie, son capital compterait en charge.'
                  : 'Cet encaissement ressemble au déblocage d’un emprunt (ci-dessus) : affecté à une catégorie, il compterait en recette.'}
              </p>
            )}
            {versementProbable && (
              <p className="fiche-mouvement-alerte">
                Son libellé dit un versement d’espèces : rangé en recette, il compterait deux fois les espèces que la caisse a déjà
                comptées. Si c’est un versement, classez-le « Versement d’espèces » (plus bas, sur un compte de bilan).
              </p>
            )}
            {declarationsExactes.length > 0 && (
              <p className="fiche-mouvement-alerte">
                {encaissement
                  ? 'Cet encaissement ressemble au remboursement d’un crédit de TVA (ci-dessus) : affecté à une catégorie, il compterait en recette.'
                  : 'Ce paiement ressemble au paiement d’une déclaration de TVA (ci-dessus) : affecté à une catégorie, la TVA compterait en charge.'}
              </p>
            )}
            {assuranceMaladie.categorieHabituelle && (
              <div className="carte-rapprochement">
                <p style={{ margin: 0 }}>{categorieHabituelleDite(assuranceMaladie.categorieHabituelle)}</p>
                {/* Déjà au choix (une règle l'a proposée, ou un clic) : le dire, plutôt qu'un bouton grisé sans raison (relecture à
                    l'écran du 02/12/2026). */}
                {categorieChoisie === assuranceMaladie.categorieHabituelle.categorieId ? (
                  <p className="muted" style={{ margin: 0 }}>{CATEGORIE_HABITUELLE_DEJA_CHOISIE}</p>
                ) : (
                  <div className="fiche-mouvement-boutons">
                    <button
                      type="button" className="btn btn-outline btn-sm" disabled={occupe}
                      onClick={() => { if (assuranceMaladie.categorieHabituelle) setCategorieChoisie(assuranceMaladie.categorieHabituelle.categorieId) }}
                    >
                      {BOUTON_CATEGORIE_HABITUELLE}
                    </button>
                  </div>
                )}
              </div>
            )}
            {choixDeCategorie('Affecter')}
            <div className="fiche-mouvement-boutons">
              <button type="button" className="btn btn-outline btn-sm" disabled={occupe} onClick={onVirementPersonnel}>Mouvement personnel</button>
              <button type="button" className="btn btn-outline btn-sm" disabled={occupe} onClick={onIgnorer}>{GESTE_NE_PAS_COMPTABILISER}</button>
              <button type="button" className="btn btn-outline btn-sm" disabled={occupe} onClick={onToujoursIgnorer}>Ne jamais comptabiliser ce libellé…</button>
            </div>
            <p className="fiche-mouvement-note">
              « Mouvement personnel » : un prélèvement ou un apport de l’exploitant, entre le compte pro et le compte personnel ; il s’écrit sur le compte{' '}
              {compteDirigeant} ({libelleCompteDirigeant}), face à la banque — ni charge ni recette.
            </p>
            <p className="fiche-mouvement-note">
              « {GESTE_NE_PAS_COMPTABILISER} » n’écrit rien, ni au brouillon ni au FEC : il convient à un doublon, ou à un mouvement antérieur aux
              à-nouveaux d’un dossier repris. Un vrai mouvement ignoré manque au FEC, et la Vue d’ensemble le compte.
            </p>
          </section>
        )}

        {aTraiter && ligne.montant !== 0 && (
          <section className="fiche-mouvement-section">
            <h3>Sur un compte de bilan</h3>
            <p className="fiche-mouvement-note">
              Ni charge ni recette : un virement vers un autre compte du professionnel, un dépôt de garantie versé ou rendu
              s’écrit sur un compte de bilan, face à la banque. La 2035 ne le compte pas ; le FEC le porte avec le relevé
              pour pièce.
            </p>
            {choixDeCompteDeBilan()}
          </section>
        )}

        {aTraiter && ligne.montant !== 0 && (
          <section className="fiche-mouvement-section">
            <h3>Sur plusieurs comptes</h3>
            {ventilationDepliee ? (
              <FormulaireVentilation
                ligne={ligne} categories={categories} partsExistantes={[]} assujettiTva={assujettiTva}
                compteDirigeant={compteDirigeant} occupe={occupe} verbe="Ventiler" onVentiler={onVentiler}
              />
            ) : (
              <>
                <p className="fiche-mouvement-note">
                  Un paiement qui relève de plusieurs comptes — deux dépenses, une part personnelle comme un
                  abonnement pris en charge en partie, une remise de carte créditée nette de sa commission — se
                  ventile : une part par compte, et leur somme est le mouvement.
                </p>
                <div className="fiche-mouvement-boutons">
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setVentilationDepliee(true)}>
                    Ventiler sur plusieurs comptes…
                  </button>
                </div>
              </>
            )}
          </section>
        )}

        {empruntOffert && !plausible && (
          <section className="fiche-mouvement-section">
            <h3>{deblocage ? 'Déblocage d’emprunt' : 'Échéance d’emprunt'}</h3>
            {empruntDeplie ? (
              <FormulaireEmprunt
                ligne={ligne} plan={plan} emprunts={emprunts} lignes={lignes} plausible={null} occupe={occupe}
                verbe={deblocage ? 'Rapprocher du déblocage' : 'Rapprocher de cette échéance'}
                onRapprocherEmprunt={onRapprocherEmprunt}
              />
            ) : (
              <>
                <p className="fiche-mouvement-note">
                  {deblocage
                    ? 'Les fonds reçus d’un emprunt ne sont pas une recette : ils se rapprochent de l’emprunt.'
                    : 'Un prélèvement d’emprunt se découpe : capital, intérêts et assurance ne vont pas sur le même compte.'}
                </p>
                <div className="fiche-mouvement-boutons">
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setEmpruntDeplie(true)}>
                    Rapprocher d’un emprunt…
                  </button>
                </div>
              </>
            )}
            {empruntsIncomplets && <NoteEmpruntsIncomplets />}
          </section>
        )}

        {rapprocheEmprunt && (
          <section className="fiche-mouvement-section">
            <h3>{deblocage ? 'Déblocage d’emprunt' : 'Échéance d’emprunt'}</h3>
            {empruntLie ? (
              <div className="carte-rapprochement">
                <div className="carte-rapprochement-entete">
                  <div className="carte-rapprochement-titres">
                    <strong>{empruntLie.nom}</strong>
                    <span>
                      {deblocage ? 'Fonds reçus' : `Échéance n° ${ligne.emprunt_echeance} sur ${empruntLie.duree_mois}`}
                      {empruntLie.organisme_preteur ? ` · ${empruntLie.organisme_preteur}` : ''}
                    </span>
                  </div>
                  <strong className="carte-rapprochement-montant">{formatMoney(Math.abs(ligne.montant))}</strong>
                </div>
                <dl className="decoupage-emprunt">
                  {deblocage ? (
                    <>
                      <dt>Emprunt ({plan.emprunt})</dt><dd>{formatMoney(ligne.montant)}</dd>
                    </>
                  ) : (
                    <>
                      <dt>Capital remboursé ({plan.emprunt})</dt>
                      <dd>{formatMoney(capitalDeLEcheance(ligne, decoupageDuMouvement(ligne) ?? { echeance: null, interets: 0, assurance: 0 }))}</dd>
                      <dt>Intérêts ({plan.interets_emprunt})</dt><dd>{formatMoney(ligne.emprunt_interets ?? 0)}</dd>
                      <dt>Assurance ({plan.assurance_emprunt})</dt><dd>{formatMoney(ligne.emprunt_assurance ?? 0)}</dd>
                    </>
                  )}
                </dl>
              </div>
            ) : (
              // Le lien existe, l'emprunt n'a pas été lu — une lecture partielle, que le bandeau en tête
              // de l'écran annonce déjà.
              <p className="fiche-mouvement-note">L’emprunt rapproché ne figure pas parmi les emprunts lus.</p>
            )}
            <p className="fiche-mouvement-note">
              {deblocage
                ? 'Écrit au brouillon : la banque au débit, l’emprunt au crédit — ni recette, ni charge.'
                : 'Écrit au brouillon face à la banque. Les intérêts comptent en frais financiers dans la 2035, l’assurance en primes d’assurance ; le capital n’y compte pas.'}
            </p>
            {empruntLie && !deblocage && !fige && (correctionDepliee ? (
              <FormulaireEmprunt
                ligne={ligne} plan={plan} emprunts={emprunts} lignes={lignes} plausible={null} occupe={occupe}
                verbe="Enregistrer le découpage"
                onRapprocherEmprunt={onRapprocherEmprunt}
              />
            ) : (
              <div className="fiche-mouvement-boutons">
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setCorrectionDepliee(true)}>
                  Corriger le découpage…
                </button>
              </div>
            ))}
          </section>
        )}

        {regleEnGroupe && (
          <section className="fiche-mouvement-section">
            <h3>Règle plusieurs pièces</h3>
            {reglementsIncomplets && (
              <p className="fiche-mouvement-note">
                Les parts des règlements groupés n’ont pas pu être lues en entier : celles de ce mouvement peuvent
                manquer ci-dessous, et le modifier comme l’annuler est suspendu. Rechargez la page.
              </p>
            )}
            {reglements.length > 0 ? (
              <div className="carte-rapprochement">
                <dl className="decoupage-emprunt">
                  {reglements.map((r) => (
                    <Fragment key={r.id}>
                      <dt>{libellePieceReglee(r)}</dt>
                      <dd>{formatMoney(partReglee(r))}</dd>
                    </Fragment>
                  ))}
                </dl>
              </div>
            ) : !reglementsIncomplets && (
              <p className="fiche-mouvement-note">Aucune part lue pour ce mouvement.</p>
            )}
            {/* La pastille dit combien de ses pièces restent payées en partie ou l'ont été de trop ; ici, lesquelles. */}
            {reglements.flatMap((r) => {
              if (!r.piece_id) return []
              const reste = restesAPayer.get(r.piece_id)
              const enTrop = payeesEnTrop.get(r.piece_id)
              return [
                ...(reste != null ? [(
                  <p key={`${r.id}-reste`} className="fiche-mouvement-alerte">
                    {libellePieceReglee(r)} : reste {formatMoney(reste)} à payer — rapprochez le paiement qui manque, ou vérifiez le montant de la pièce.
                  </p>
                )] : []),
                ...(enTrop != null ? [(
                  <p key={`${r.id}-trop`} className="fiche-mouvement-alerte">
                    {libellePieceReglee(r)} : payée {formatMoney(enTrop)} de trop — un paiement en double ?
                  </p>
                )] : []),
              ]
            })}
            {/* Ce qui ne justifie plus rien, dit ici — c'est l'écran où l'on arbitre ce mouvement. */}
            {incoherencesGroupe.map((i) => (
              <p key={i.raison} className="fiche-mouvement-alerte">
                {i.raison === 'part_sans_piece'
                  ? `Une pièce que ce mouvement réglait a été supprimée : sa part (${formatMoney(Math.abs(i.montant))}) ne justifie plus rien. Modifiez le règlement, ou annulez-le.`
                  : `Les parts ne font plus le montant du mouvement (écart de ${formatMoney(Math.abs(i.montant))}) : la 2035 compte ce qu’elles disent, l’écriture autre chose. Modifiez le règlement, ou annulez-le.`}
              </p>
            ))}
            <p className="fiche-mouvement-note">
              Montants dans le sens du mouvement : un avoir déduit du virement y figure en négatif. Chaque pièce compte
              pour sa part à la date du mouvement, dans la 2035 comme dans la déclaration de TVA, et son écriture reçoit
              une contrepartie banque de ce montant.
            </p>
            {/* Les pièces lues en partie : la part d'une pièce non lue se dirait « inexistante » et pousserait à la retirer
                (ventilation-groupe#2) — la modification attend la liste entière. */}
            {!reglementsIncomplets && !fige && piecesIncompletes && (
              <p className="fiche-mouvement-note">
                Les pièces du dossier n’ont pas pu être lues en entier : une pièce de ce règlement peut manquer à la liste, et le
                modifier est suspendu. Rechargez la page.
              </p>
            )}
            {!reglementsIncomplets && !fige && !piecesIncompletes && (modificationReglementDepliee ? (
              <FormulaireReglementGroupe
                ligne={ligne} pieces={piecesReglables} paiements={paiements} partsExistantes={reglements}
                suspension={suspensionDuReglement}
                exemplairesDesSources={exemplairesDesSources.raisons}
                occupe={occupe} verbe="Enregistrer le règlement" onRegler={onReglerEnGroupe}
              />
            ) : (
              <div className="fiche-mouvement-boutons">
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setModificationReglementDepliee(true)}>
                  Modifier le règlement…
                </button>
              </div>
            ))}
          </section>
        )}

        {ventile && (
          <section className="fiche-mouvement-section">
            <h3>Ventilé sur plusieurs comptes</h3>
            {ventilationsIncompletes && (
              <p className="fiche-mouvement-note">
                Les parts des mouvements ventilés n’ont pas pu être lues en entier : celles de ce mouvement peuvent
                manquer ci-dessous, et la modifier est suspendu. Rechargez la page.
              </p>
            )}
            {ventilations.length > 0 ? (
              <div className="carte-rapprochement">
                <dl className="decoupage-emprunt">
                  {ventilations.map((v) => (
                    <Fragment key={v.id}>
                      <dt>{libellePart(v)}</dt>
                      <dd>{formatMoney(montantSaisi(ligne, v))}</dd>
                    </Fragment>
                  ))}
                </dl>
              </div>
            ) : !ventilationsIncompletes && (
              <p className="fiche-mouvement-note">Aucune part lue pour ce mouvement.</p>
            )}
            {/* Ce que la 2035 ne comptera pas, dit ici — c'est l'écran où l'on arbitre ce mouvement. */}
            {ventilationIncoherente && (
              <p className="fiche-mouvement-alerte">
                Les parts enregistrées ne font plus le montant du mouvement : la 2035 compte ce qu’elles disent,
                l’écriture autre chose. Modifiez la ventilation, ou annulez-la.
              </p>
            )}
            {!fige && partsHorsResultat.length > 0 && (
              <p className="fiche-mouvement-alerte">
                {partsHorsResultat.length > 1
                  ? `Les comptes de ${partsHorsResultat.map((c) => `« ${c.libelle} »`).join(', ')} ne sont plus des comptes de charge ou de produit : leurs parts ne comptent dans aucun total, et l’écriture n’est plus juste. Modifiez la ventilation.`
                  : `Le compte de « ${partsHorsResultat[0].libelle} » n’est plus un compte de charge ou de produit : sa part ne compte dans aucun total, et l’écriture n’est plus juste. Modifiez la ventilation.`}
              </p>
            )}
            {!fige && partsRecetteSansTaux.length > 0 && (
              <p className="fiche-mouvement-alerte">
                {partsRecetteSansTaux.length > 1
                  ? `Le dossier est assujetti à la TVA et ${partsRecetteSansTaux.length} parts de recette n’ont pas de taux : leur TVA n’est dans aucune déclaration, et la 2035 la compte en recette. Modifiez la ventilation pour choisir leur taux.`
                  : `Le dossier est assujetti à la TVA et la part « ${libellePart(partsRecetteSansTaux[0])} » n’a pas de taux : sa TVA n’est dans aucune déclaration, et la 2035 la compte en recette. Modifiez la ventilation pour choisir son taux.`}
              </p>
            )}
            {!fige && partsSansPoste.length > 0 && (
              <p className="fiche-mouvement-alerte">
                {partsSansPoste.length > 1
                  ? `${partsSansPoste.map((c) => `« ${c.libelle} »`).join(', ')} n’ont pas de poste 2035 : leurs parts n’entrent dans aucun total de la 2035 tant qu’il n’est pas renseigné (Clôture).`
                  : `« ${partsSansPoste[0].libelle} » n’a pas de poste 2035 : sa part n’entre dans aucun total de la 2035 tant qu’il n’est pas renseigné (Clôture).`}
              </p>
            )}
            <p className="fiche-mouvement-note">
              Écrit au brouillon face à la banque, une ligne par part. Chaque part compte dans la 2035 dans le poste
              de sa catégorie, à la date du mouvement ; la part personnelle n’y compte pas.
            </p>
            {!ventilationsIncompletes && !fige && (modificationDepliee ? (
              <FormulaireVentilation
                ligne={ligne} categories={categories} partsExistantes={ventilations} assujettiTva={assujettiTva}
                compteDirigeant={compteDirigeant} occupe={occupe} verbe="Enregistrer la ventilation" onVentiler={onVentiler}
              />
            ) : (
              <div className="fiche-mouvement-boutons">
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setModificationDepliee(true)}>
                  Modifier la ventilation…
                </button>
              </div>
            ))}
          </section>
        )}

        {ligne.prelevement_personnel && (
          <section className="fiche-mouvement-section">
            <h3>Mouvement personnel</h3>
            <p className="fiche-mouvement-note">
              {ligne.montant < 0 ? 'Prélèvement de l’exploitant' : 'Apport de l’exploitant'}. Ni charge ni recette : il s’écrit sur le compte {compteDirigeant} ({libelleCompteDirigeant}), face
              à la banque.{!fige && ' « Remettre à traiter » retire aussi son écriture ; l’onglet Virements dit si elle manque, et l’écrit.'}
            </p>
          </section>
        )}

        {surCompteDeBilan && (
          <section className="fiche-mouvement-section">
            <h3>Écrit sur un compte de bilan</h3>
            <div className="carte-rapprochement">
              <div className="carte-rapprochement-entete">
                <div className="carte-rapprochement-titres">
                  <strong>{compteDeBilanPropose?.libelle ?? libelleCompteDeBilan ?? 'Compte de bilan'}</strong>
                  <span>
                    Compte {ligne.compte_bilan}
                    {compteDeBilanPropose && libelleCompteDeBilan ? ` — ${libelleCompteDeBilan}` : ''}
                    {ligne.montant < 0 ? ' · au débit' : ' · au crédit'}
                  </span>
                </div>
              </div>
            </div>
            <p className="fiche-mouvement-note">
              Ni charge ni recette : écrit au brouillon face à la banque, à la date du mouvement. La 2035 ne le compte pas ;
              le FEC le porte au journal de banque, avec le relevé pour pièce.
              {compteDeBilanPropose ? ` ${compteDeBilanPropose.aide}` : ''}
            </p>
            {surLaCaisse && caisseTenable && caisse.etat === 'lue' && (
              <>
                <p className="fiche-mouvement-note">
                  Dans la caisse : sans ce mouvement, la caisse du {formatDate(ligne.date)} serait de {euros(caisse.soldeSans)} ; avec
                  lui, elle est de {euros(caisse.soldeAvec)}.
                </p>
                {!fige && caisse.refusDuRetrait && <p className="fiche-mouvement-alerte">{caisse.refusDuRetrait}</p>}
              </>
            )}
            {surLaCaisse && caisseTenable && caisse.etat === 'pas_lue' && !fige && (
              <p className="fiche-mouvement-alerte">{refusDeLaCaisse(null)}</p>
            )}
            {!fige && (changementCompteDeplie ? choixDeCompteDeBilan() : (
              <div className="fiche-mouvement-boutons">
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setChangementCompteDeplie(true)}>
                  Changer de compte…
                </button>
              </div>
            ))}
          </section>
        )}

        {paieUneDeclaration && (
          <section className="fiche-mouvement-section">
            <h3>{encaissement ? 'Remboursement de TVA' : 'Paiement de TVA'}</h3>
            {suiviPaye ? (
              <CarteDeclarationTva
                declaration={suiviPaye.declaration}
                suivi={releveIncomplet ? null : suiviPaye}
                encaissement={encaissement}
              />
            ) : (
              // Le lien existe, la déclaration n'a pas été lue — une lecture partielle, que le bandeau en tête de l'écran
              // annonce déjà.
              <p className="fiche-mouvement-note">La déclaration rapprochée ne figure pas parmi les déclarations de TVA lues.</p>
            )}
            <p className="fiche-mouvement-note">
              {noteEcritureTva}{!fige && ' « Annuler le rapprochement » retire aussi son écriture.'}
            </p>
            {!fige && (changementDeclarationDeplie ? choixDeDeclarationTva('Rapprocher de celle-ci') : (
              <div className="fiche-mouvement-boutons">
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setChangementDeclarationDeplie(true)}>
                  Changer de déclaration…
                </button>
              </div>
            ))}
          </section>
        )}

        {ligne.statut === 'ignoree' && !ligne.prelevement_personnel && !fige && (
          <p className="fiche-mouvement-note">
            Ignoré : ce mouvement n’est écrit nulle part, ni au brouillon ni au FEC. Cela convient à un doublon, ou à un
            mouvement antérieur aux à-nouveaux d’un dossier repris ; sinon, remettez-le à traiter pour le classer.
          </p>
        )}

        {affecte && (
          <section className="fiche-mouvement-section">
            <h3>Affecté à</h3>
            {categorieAffectee ? (
              <div className="carte-rapprochement">
                <div className="carte-rapprochement-entete">
                  <div className="carte-rapprochement-titres">
                    <strong>{categorieAffectee.libelle}</strong>
                    <span>
                      Compte {categorieAffectee.compte_comptable ?? '—'}
                      {categorieAffectee.poste_2035 ? ` · ${categorieAffectee.poste_2035}` : ''}
                      {tauxAffecte != null ? ` · TVA ${libelleTaux(tauxAffecte)}` : ''}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              // Le lien existe, la catégorie n'a pas été lue — une lecture partielle, que le bandeau en
              // tête de l'écran annonce déjà.
              <p className="fiche-mouvement-note">La catégorie affectée ne figure pas parmi les catégories lues.</p>
            )}
            {/* Ce que la 2035 ne comptera pas, dit ici — c'est l'écran où l'on arbitre ce mouvement. */}
            {!fige && categorieAffectee && !natureAffectee && (
              <p className="fiche-mouvement-alerte">
                Le compte de cette catégorie n’est plus un compte de charge ou de produit : ce mouvement
                ne compte dans aucun total, et son écriture n’est plus juste. Réaffectez-le.
              </p>
            )}
            {/* Une recette affectée avant que le dossier devienne assujetti : sa TVA n'est dans aucune CA3 tant
                qu'on ne choisit pas son taux — le point que la Checklist compte. */}
            {!fige && tauxRequis(assujettiTva, natureAffectee) && ligne.taux_tva == null && (
              <p className="fiche-mouvement-alerte">
                Le dossier est assujetti à la TVA et cette recette n’a pas de taux : sa TVA n’est dans aucune
                déclaration, et la 2035 la compte en recette. Choisissez son taux ci-dessous et réaffectez-la.
              </p>
            )}
            {!fige && categorieAffectee && natureAffectee && !categorieAffectee.poste_2035 && (
              <p className="fiche-mouvement-alerte">
                Cette catégorie n’a pas de poste 2035 : ce mouvement n’entre dans aucun total de la 2035
                tant qu’il n’est pas renseigné (Clôture).
              </p>
            )}
            {!fige && choixDeCategorie('Réaffecter')}
          </section>
        )}

        {ligne.statut === 'rapprochee' && !sansObjet && !affecte && !rapprocheEmprunt && !ventile && !regleEnGroupe && !surCompteDeBilan && !paieUneDeclaration && (
          <section className="fiche-mouvement-section">
            <h3>Rapproché avec</h3>
            {piecePayee && <CartePiece piece={piecePayee} />}
            {paiementDeLaDetteReprise && (
              <SectionDeLaDetteReprise geste={paiementDeLaDetteReprise} fige={fige} occupe={occupe} onEcrire={onEcrirePaiementDeLaDetteReprise} />
            )}
            {/* GEN-Q3 (A) : dit avant le clic — en trésorerie, une pièce que plus aucun paiement ne règle ne s'écrit pas. */}
            {piecePayee && !fige && modeComptable === 'tresorerie' && !paiementDeLaDetteReprise && (
              <p className="fiche-mouvement-note">
                « Annuler le rapprochement » retire aussi l’écriture de cette pièce si aucun autre paiement ne la
                règle (une note de frais écrite face à l’exploitant garde la sienne) : elle reviendra à la
                génération qui suivra son paiement.
              </p>
            )}
            {cotisationPayee && <CarteCotisation cotisation={cotisationPayee} />}
            {cotisationPayee && avisDExerciceDit(cotisationPayee)}
            {ecritureEcheancePayee.length > 0 && (
              <p className="fiche-mouvement-note">
                S’écrit face à la banque :{' '}
                {ecritureEcheancePayee.map((l) => `${formatMoney(l.montant)} au ${l.compte} — ${LIBELLES_COMPTES[l.compte] ?? l.compte}${l.compte === plan.exploitant ? ' (sa CSG-CRDS)' : ''}`).join(' ; ')}.
                {!fige && ' « Annuler le rapprochement » retire aussi son écriture ; l’onglet Cotisations dit si elle manque, et l’écrit.'}
              </p>
            )}
            {/* Le lien existe mais la ligne n'a pas été lue — une lecture partielle, que le bandeau en
                tête de l'écran annonce déjà. Dit ici plutôt qu'une section vide sous « Rapproché avec ». */}
            {ligne.piece_id && !piecePayee && <p className="fiche-mouvement-note">La pièce rapprochée ne figure pas parmi les pièces lues.</p>}
            {ligne.cotisation_id && !cotisationPayee && <p className="fiche-mouvement-note">L’échéance rapprochée ne figure pas parmi les échéances lues.</p>}
            {refusEcheancePayee && (
              <p className="fiche-mouvement-alerte">
                Ce rapprochement ne peut pas s’écrire : {refusEcheancePayee} L’échéance reste comptée à sa date, et
                le mouvement manque au FEC.{!fige && ' Annulez-le pour le refaire.'}
              </p>
            )}
          </section>
        )}
        {sansObjet && (
          <p className="fiche-mouvement-alerte">
            La pièce ou l’échéance que désignait ce rapprochement a été supprimée : ce mouvement n’est plus
            rattaché à rien. Annulez le rapprochement pour le refaire.
          </p>
        )}
        </>)}

        <FilDuMouvement
          dossierId={dossierId}
          ligne={ligne}
          envois={envoisDuClient}
          acces={accesDuReleve}
          occupe={occupe}
          onDemander={onDemanderAuClient}
          onSupprimer={onSupprimerMessage}
        />

        {/* Le mode de règlement (EXP58-Q1) : sur tout mouvement, classé ou non — un fait du relevé, que le FEC écrit. */}
        <ModeDeReglementDuMouvement
          fiche={modeDeLaFiche(ligne, figeePar, modeComptable, MODE_DE_REGLEMENT_PREVU)}
          montant={ligne.montant}
          occupe={occupe}
          erreur={modeDeReglement.erreur}
          onPoser={modeDeReglement.onPoser}
        />

        {/* Traçabilité de l'import (voir audit ergonomie) — surtout utile quand le libellé est retombé
            sur le générique « Mouvement bancaire » : de quoi retrouver le fichier et la ligne d'origine
            sans rouvrir le relevé. Absente sur tout import antérieur à cet ajout. */}
        {/* La date de valeur que le relevé portait (EXP58-Q4) : une ligne discrète, que rien ne calcule encore. */}
        {DATE_DE_VALEUR_PREVUE && typeof ligne.date_valeur === 'string' && (
          <p className="fiche-mouvement-origine">Date de valeur selon la banque : {formatDate(ligne.date_valeur)}</p>
        )}
        {(ligne.source_fichier || (ligne.libelle_brut && ligne.libelle_brut !== ligne.libelle)) && (
          <p className="fiche-mouvement-origine">
            {ligne.source_fichier && <>Importé depuis « {ligne.source_fichier} »</>}
            {ligne.source_fichier && ligne.libelle_brut && ligne.libelle_brut !== ligne.libelle && ' — '}
            {ligne.libelle_brut && ligne.libelle_brut !== ligne.libelle && <>ligne brute : {ligne.libelle_brut}</>}
          </p>
        )}
      </div>

      {libre && principal && <div className="fiche-mouvement-pied">{principal}</div>}
    </div>
  )
}

function NoteDeclarationsIncompletes() {
  return (
    <p className="fiche-mouvement-note">
      Les déclarations de TVA n’ont pas pu être lues en entier : une déclaration peut manquer à ce choix. Rechargez la page.
    </p>
  )
}

function NoteEmpruntsIncomplets() {
  return (
    <p className="fiche-mouvement-note">
      La liste des emprunts n’a pas pu être lue en entier : un emprunt peut manquer à ce choix. Rechargez la page.
    </p>
  )
}

// LA CARTE D'UN MOUVEMENT QUE SES VENTES FACTURÉES PORTENT (étape VF5a1) : ses encaissements, leur auteur reconnu parmi les
// accès lus en entier, ce qu'ils font ensemble, puis pourquoi rien d'autre ne s'offre — les mots de la garde G2 — et où la
// suite se passe. Aucun geste : la règle et les phrases sont dans lib/mouvementsDesVentes.ts.
function CarteDeLaVente({ vente, acces }: { vente: Extract<VenteDuMouvement, { etat: 'porte' }>['mouvement']; acces: AccesDuReleve }) {
  const carte = carteDeVente(vente, acces.acces)
  return (
    <section className="fiche-mouvement-section" aria-label={carte.titre}>
      <h3>{carte.titre}</h3>
      <div className="carte-rapprochement">
        <dl className="decoupage-emprunt">
          {carte.lignes.map((l) => (
            <Fragment key={l.cle}>
              <dt>
                {l.libelle}
                {l.parLeClient && <> <span className="badge badge-neutral" title={l.parLeClient.titre}>{l.parLeClient.libelle}</span></>}
              </dt>
              <dd>{formatMoney(l.montant)}</dd>
            </Fragment>
          ))}
        </dl>
      </div>
      {carte.ensemble && <p className="fiche-mouvement-note">{carte.ensemble}</p>}
      {carte.noteDesAuteurs && <p className="fiche-mouvement-note">{carte.noteDesAuteurs}</p>}
      <p className="fiche-mouvement-note">{carte.pourquoi}</p>
      <p className="fiche-mouvement-note">{carte.suite}</p>
    </section>
  )
}

// LES GESTES DU CABINET SUR UN CRÉDIT D'UN DOSSIER BASCULÉ (étape VF5c) : classer un mouvement réservé par ses encaissements,
// retirer ce classement, rattacher un encaissement enregistré sans mouvement, ouvrir la fenêtre des encaissements d'une
// facture sur ce crédit. Les candidats, leur ordre, les refus de la base et les phrases viennent de
// lib/mouvementsDesVentes.ts (`gestesDuCredit`) ; ici, l'affichage seul. Un choix ne part qu'au clic, jamais au changement
// de la liste, et l'onglet confirme avant d'écrire.
function GestesDeLaVente({ gestes, occupe, onClasser, onRetirer, onRattacher, onEnregistrer }: {
  gestes: GestesDuCredit
  occupe: boolean
  onClasser: () => void
  onRetirer: () => void
  onRattacher: (encaissementId: string) => void
  onEnregistrer: (factureId: string) => void
}) {
  if (gestes.etat === 'aucun') return null
  if (gestes.etat === 'classe') {
    return (
      <section className="fiche-mouvement-section" aria-label={TITRE_RETIRER}>
        <h3>{TITRE_RETIRER}</h3>
        <p className="fiche-mouvement-note">
          Le mouvement redevient à traiter, toujours réservé à ses encaissements ; ses écritures deviennent « à retirer » dans
          l’onglet Écritures.
        </p>
        {gestes.retrait.refus && <p className="fiche-mouvement-alerte">{gestes.retrait.refus}</p>}
        <div className="fiche-mouvement-boutons">
          <button type="button" className="btn btn-outline btn-sm" disabled={occupe || gestes.retrait.refus !== null} onClick={onRetirer}>
            {TITRE_RETIRER}
          </button>
        </div>
      </section>
    )
  }
  return (
    <>
      {gestes.etat === 'reserve' && (
        <section className="fiche-mouvement-section" aria-label={TITRE_CLASSER}>
          <h3>{TITRE_CLASSER}</h3>
          <p className="fiche-mouvement-note">{gestes.ensemble}</p>
          {gestes.classement.refus && <p className="fiche-mouvement-alerte">{gestes.classement.refus}</p>}
          <div className="fiche-mouvement-boutons">
            <button type="button" className="btn btn-primary btn-sm" disabled={occupe || gestes.classement.refus !== null} onClick={onClasser}>
              {TITRE_CLASSER}
            </button>
          </div>
        </section>
      )}
      {gestes.complement && (
        <ComplementDuCreditVue complement={gestes.complement} occupe={occupe} onRattacher={onRattacher} onEnregistrer={onEnregistrer} />
      )}
    </>
  )
}

function ComplementDuCreditVue({ complement, occupe, onRattacher, onEnregistrer }: {
  complement: ComplementDuCredit
  occupe: boolean
  onRattacher: (encaissementId: string) => void
  onEnregistrer: (factureId: string) => void
}) {
  const [encaissementChoisi, setEncaissementChoisi] = useState('')
  const [factureChoisie, setFactureChoisie] = useState('')
  // Un choix qui a quitté la liste (rattaché, encaissé entre-temps) n'est plus un choix.
  const rattachable = complement.rattachables.find((e) => e.id === encaissementChoisi) ?? null
  const aEncaisser = complement.factures.find((f) => f.facture.id === factureChoisie) ?? null
  if (complement.note) return <p className="fiche-mouvement-note">{complement.note}</p>
  return (
    <>
      {/* EN TÊTE, les candidats de ses ventes facturées (étape VF5e) : le plus petit écart d'abord, chacun avec ce qui le
          désigne. Le bouton est le geste de sa liste plus bas — rattacher, ou ouvrir la fenêtre —, que l'onglet confirme. */}
      {complement.proposes.length > 0 && (
        <section className="fiche-mouvement-section" aria-label={TITRE_PROPOSES}>
          <h3>{TITRE_PROPOSES}</h3>
          {complement.proposes.map((p) => {
            const rattachable = p.genre === 'encaissement' ? complement.rattachables.find((e) => e.id === p.id) ?? null : null
            const aEncaisserIci = p.genre === 'facture' ? complement.factures.find((f) => f.facture.id === p.id) ?? null : null
            return (
              <div key={`${p.genre}-${p.id}`} className="carte-rapprochement">
                <div className="carte-rapprochement-entete">
                  <div className="carte-rapprochement-titres">
                    <strong>{p.titre}</strong>
                    <span>{p.libelle}</span>
                  </div>
                  <strong className="carte-rapprochement-montant">{formatMoney(p.montantCentimes / 100)}</strong>
                </div>
                <ListeSignaux signaux={p.signaux.map((texte) => ({ ok: true, texte }))} />
                <div className="carte-rapprochement-actions">
                  {rattachable && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      disabled={occupe || rattachable.refus !== null}
                      onClick={() => onRattacher(rattachable.id)}
                    >
                      Rattacher celui-ci
                    </button>
                  )}
                  {aEncaisserIci && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      disabled={occupe}
                      onClick={() => onEnregistrer(aEncaisserIci.facture.id)}
                    >
                      Enregistrer son encaissement…
                    </button>
                  )}
                </div>
              </div>
            )
          })}
          <p className="fiche-mouvement-note">
            Proposé par ses ventes facturées, jamais écrit : rattacher se confirme, et l’encaissement d’une facture se saisit
            dans sa fenêtre, ce mouvement imposé.
          </p>
        </section>
      )}
      {complement.rattachables.length > 0 && (
        <section className="fiche-mouvement-section" aria-label={TITRE_RATTACHER}>
          <h3>{TITRE_RATTACHER}</h3>
          <div className="field">
            <div className="fiche-mouvement-choix">
              <select aria-label="Encaissement à rattacher" value={rattachable?.id ?? ''} onChange={(e) => setEncaissementChoisi(e.target.value)}>
                <option value="">— Choisir —</option>
                {complement.rattachables.map((e) => (
                  <option key={e.id} value={e.id}>{e.libelle} · {formatMoney(e.montant)}</option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-outline"
                disabled={occupe || rattachable === null || rattachable.refus !== null}
                onClick={() => { if (rattachable) onRattacher(rattachable.id) }}
              >
                Rattacher
              </button>
            </div>
          </div>
          {/* La liste tronque son libellé dans un volet étroit : le choix se relit en entier. */}
          {rattachable && <p className="fiche-mouvement-note">{rattachable.libelle} : {formatMoney(rattachable.montant)}</p>}
          {rattachable?.refus && <p className="fiche-mouvement-alerte">{rattachable.refus}</p>}
        </section>
      )}
      {complement.factures.length > 0 && (
        <section className="fiche-mouvement-section" aria-label={TITRE_ENREGISTRER}>
          <h3>{TITRE_ENREGISTRER}</h3>
          <div className="field">
            <div className="fiche-mouvement-choix">
              <select aria-label="Facture à encaisser" value={aEncaisser?.facture.id ?? ''} onChange={(e) => setFactureChoisie(e.target.value)}>
                <option value="">— Choisir —</option>
                {complement.factures.map((f) => <option key={f.facture.id} value={f.facture.id}>{f.libelle}</option>)}
              </select>
              <button
                type="button"
                className="btn btn-outline"
                disabled={occupe || aEncaisser === null}
                onClick={() => { if (aEncaisser) onEnregistrer(aEncaisser.facture.id) }}
              >
                Enregistrer…
              </button>
            </div>
          </div>
          {aEncaisser && <p className="fiche-mouvement-note">{aEncaisser.libelle}</p>}
          <p className="fiche-mouvement-note">
            La fenêtre des encaissements s’ouvre sur la facture choisie, ce mouvement imposé : la date, le moyen et le montant
            s’y vérifient avant l’envoi.
          </p>
        </section>
      )}
    </>
  )
}

// LES GESTES DU CABINET SUR UN DÉBIT D'UN DOSSIER BASCULÉ (étape VF5d) : le chèque revenu impayé, la somme rendue —
// classer un débit réservé par ses contre-passations, retirer ce classement, rattacher une contre-passation enregistrée
// sans mouvement, ouvrir la fenêtre des encaissements sur la contre-passation d'un encaissement — déclaré, ou, depuis
// l'étape VF5d2, jamais déclaré —, ce débit imposé. Les candidats, leur ordre, les refus de la base et les phrases
// viennent de lib/mouvementsDesVentes.ts (`gestesDuDebit`) ; ici, l'affichage seul. Un choix ne part qu'au clic, et
// l'onglet confirme avant d'écrire.
function GestesDuDebitVue({ gestes, occupe, onClasser, onRetirer, onRattacher, onContrePasser }: {
  gestes: GestesDuDebit
  occupe: boolean
  onClasser: () => void
  onRetirer: () => void
  onRattacher: (encaissementId: string) => void
  onContrePasser: (encaissementId: string) => void
}) {
  if (gestes.etat === 'aucun') return null
  if (gestes.etat === 'classe') {
    return (
      <section className="fiche-mouvement-section" aria-label={TITRE_RETIRER}>
        <h3>{TITRE_RETIRER}</h3>
        <p className="fiche-mouvement-note">
          Le débit redevient à traiter, toujours réservé à ses contre-passations ; ses écritures deviennent « à retirer » dans
          l’onglet Écritures.
        </p>
        {gestes.retrait.refus && <p className="fiche-mouvement-alerte">{gestes.retrait.refus}</p>}
        <div className="fiche-mouvement-boutons">
          <button type="button" className="btn btn-outline btn-sm" disabled={occupe || gestes.retrait.refus !== null} onClick={onRetirer}>
            {TITRE_RETIRER}
          </button>
        </div>
      </section>
    )
  }
  return (
    <>
      {gestes.etat === 'reserve' && (
        <section className="fiche-mouvement-section" aria-label={TITRE_CLASSER_DEBIT}>
          <h3>{TITRE_CLASSER_DEBIT}</h3>
          <p className="fiche-mouvement-note">{gestes.ensemble}</p>
          {gestes.classement.refus && <p className="fiche-mouvement-alerte">{gestes.classement.refus}</p>}
          <div className="fiche-mouvement-boutons">
            <button type="button" className="btn btn-primary btn-sm" disabled={occupe || gestes.classement.refus !== null} onClick={onClasser}>
              {TITRE_CLASSER_DEBIT}
            </button>
          </div>
        </section>
      )}
      {gestes.complement && (
        <ComplementDuDebitVue complement={gestes.complement} occupe={occupe} onRattacher={onRattacher} onContrePasser={onContrePasser} />
      )}
    </>
  )
}

// Ce qu'une ligne de la fiche d'un débit dit de son client quand le libellé du débit le cite (étape VF5e) : un signal, que
// l'ordre de la liste suit après l'écart — jamais un choix fait à la place du cabinet.
const CLIENT_CITE = 'client cité au libellé'

function ComplementDuDebitVue({ complement, occupe, onRattacher, onContrePasser }: {
  complement: ComplementDuDebit
  occupe: boolean
  onRattacher: (encaissementId: string) => void
  onContrePasser: (encaissementId: string) => void
}) {
  const [contrePassationChoisie, setContrePassationChoisie] = useState('')
  const [encaissementChoisi, setEncaissementChoisi] = useState('')
  // CHOIX-Q2 (B) : d'emblée les encaissements des 92 derniers jours, les autres sur un clic — la liste entière reste offerte.
  const [tousLesEncaissements, setTousLesEncaissements] = useState(false)
  const encaissementsOfferts = tousLesEncaissements ? complement.aContrePasser : complement.aContrePasser.filter((e) => e.recent)
  const encaissementsAnciens = complement.aContrePasser.length - complement.aContrePasser.filter((e) => e.recent).length
  // Un choix qui a quitté la liste (rattachée, contre-passé entre-temps) n'est plus un choix.
  const rattachable = complement.rattachables.find((e) => e.id === contrePassationChoisie) ?? null
  const aContrePasser = encaissementsOfferts.find((e) => e.id === encaissementChoisi) ?? null
  if (complement.note) return <p className="fiche-mouvement-note">{complement.note}</p>
  return (
    <>
      {complement.rattachables.length > 0 && (
        <section className="fiche-mouvement-section" aria-label={TITRE_RATTACHER_CONTRE_PASSATION}>
          <h3>{TITRE_RATTACHER_CONTRE_PASSATION}</h3>
          <div className="field">
            <div className="fiche-mouvement-choix">
              <select aria-label="Contre-passation à rattacher" value={rattachable?.id ?? ''} onChange={(e) => setContrePassationChoisie(e.target.value)}>
                <option value="">— Choisir —</option>
                {complement.rattachables.map((e) => (
                  <option key={e.id} value={e.id}>{e.libelle} · {formatMoney(e.montant)}{e.clientCite ? ` · ${CLIENT_CITE}` : ''}</option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-outline"
                disabled={occupe || rattachable === null || rattachable.refus !== null}
                onClick={() => { if (rattachable) onRattacher(rattachable.id) }}
              >
                Rattacher
              </button>
            </div>
          </div>
          {/* La liste tronque son libellé dans un volet étroit : le choix se relit en entier. */}
          {rattachable && (
            <p className="fiche-mouvement-note">
              {rattachable.libelle} : {formatMoney(rattachable.montant)}{rattachable.clientCite ? ` — ${CLIENT_CITE}.` : ''}
            </p>
          )}
          {rattachable?.refus && <p className="fiche-mouvement-alerte">{rattachable.refus}</p>}
        </section>
      )}
      {complement.aContrePasser.length > 0 && (
        <section className="fiche-mouvement-section" aria-label={TITRE_CONTRE_PASSER}>
          <h3>{TITRE_CONTRE_PASSER}</h3>
          <div className="field">
            <div className="fiche-mouvement-choix">
              <select aria-label="Encaissement à contre-passer" value={aContrePasser?.id ?? ''} onChange={(e) => setEncaissementChoisi(e.target.value)}>
                <option value="">— Choisir —</option>
                {encaissementsOfferts.map((e) => (
                  <option key={e.id} value={e.id}>{e.libelle} · {formatMoney(e.montant)}{e.clientCite ? ` · ${CLIENT_CITE}` : ''}</option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-outline"
                disabled={occupe || aContrePasser === null}
                onClick={() => { if (aContrePasser) onContrePasser(aContrePasser.id) }}
              >
                Contre-passer…
              </button>
            </div>
          </div>
          {!tousLesEncaissements && encaissementsAnciens > 0 && (
            <p className="fiche-mouvement-note">
              {encaissementsOfferts.length === 0
                ? `Aucun encaissement des ${JOURS_DES_ENCAISSEMENTS_RECENTS} jours qui précèdent ce débit ne se contre-passe ici. `
                : `La liste montre les encaissements des ${JOURS_DES_ENCAISSEMENTS_RECENTS} jours qui précèdent ce débit. `}
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setTousLesEncaissements(true)}>
                Voir tous les encaissements ({complement.aContrePasser.length})
              </button>
            </p>
          )}
          {aContrePasser && (
            <p className="fiche-mouvement-note">
              {aContrePasser.libelle} : {formatMoney(aContrePasser.montant)}{aContrePasser.clientCite ? ` — ${CLIENT_CITE}.` : ''}
            </p>
          )}
          {aContrePasser && <p className="fiche-mouvement-note">{aContrePasser.apres}</p>}
          {aContrePasser && <p className="fiche-mouvement-note">{aContrePasser.declaration}</p>}
          <p className="fiche-mouvement-note">
            La fenêtre de la facture s’ouvre, l’encaissement et ce débit déjà choisis : la date et le motif s’y vérifient
            avant l’envoi. Déclaré, l’encaissement se contre-passe, puis la contre-passation se déclare ; jamais déclaré, il
            peut aussi se retirer — retirer efface le fait, contre-passer le garde.
          </p>
        </section>
      )}
    </>
  )
}

// LE PAIEMENT DE LA DETTE REPRISE, DANS « RAPPROCHÉ AVEC » (BIENREPRIS-Q1 (C)) : la facture d'un bien acquis avant l'ouverture
// n'écrit rien, la balance reprise portant sa dette ; ce que le mouvement paie s'écrit ici, ou se dit pourquoi pas. Le refus que la
// base opposerait est dit avant le clic, le bouton grisé ; rien ne s'offre sur un mouvement figé.
function SectionDeLaDetteReprise({ geste, fige, occupe, onEcrire }: {
  geste: GesteDuPaiementDeLaDetteReprise; fige: boolean; occupe: boolean; onEcrire: () => void
}) {
  if (geste.etat === 'illisible') {
    return <p className="fiche-mouvement-alerte">Le paiement d’une dette reprise ne se propose pas : {geste.motif}.</p>
  }
  if (geste.etat === 'sans_dette') {
    return (
      <p className="fiche-mouvement-alerte">
        Cette pièce est la facture d’un bien acquis avant l’ouverture du dossier, mais la balance reprise ne porte aucune dette au
        compte des fournisseurs d’immobilisations du plan ({geste.dette}) : ce paiement ne s’écrit pas ici, et le 512 s’écarte du
        relevé de son montant. Si le mouvement paie autre chose, annulez ce rapprochement ; si la date d’acquisition du registre est
        fausse, corrigez-la (Immobilisations ; un bien sorti du registre : retirez d’abord sa sortie, corrigez la date, puis
        ressaisissez-la).
      </p>
    )
  }
  const lignes = geste.ecriture.map((l) => `${formatMoney(l.montant)} au ${l.sens === 'debit' ? 'débit' : 'crédit'} du ${l.compte}`).join(', ')
  return (
    <>
      <p className="fiche-mouvement-note">
        Cette pièce est la facture d’un bien acquis avant l’ouverture du dossier : elle n’écrit rien, la balance reprise portant sa
        dette au {geste.dette} ({formatMoney(geste.repriseCentimes / 100)}
        {geste.payeCentimes !== 0 && `, dont ${formatMoney(geste.payeCentimes / 100)} déjà payés depuis l’ouverture`}).
        {geste.ecrite === 'ecrit' ? ` Le paiement de cette dette est écrit : ${lignes}.` : ` Son paiement s’écrit : ${lignes}.`}
        {!fige && ' « Annuler le rapprochement » retire aussi cette écriture.'}
      </p>
      {geste.ecrite === 'a_reecrire' && (
        <p className="fiche-mouvement-alerte">L’écriture de ce paiement ne fait plus le montant du mouvement à sa date : réécrivez-la.</p>
      )}
      {!fige && geste.ecrite !== 'ecrit' && (
        <>
          {geste.refus && <p className="fiche-mouvement-alerte">{geste.refus}</p>}
          <div className="fiche-mouvement-boutons">
            <button type="button" className="btn btn-outline" disabled={occupe || geste.refus !== null} onClick={onEcrire}>
              {geste.ecrite === 'a_reecrire' ? 'Réécrire le paiement de la dette reprise' : 'Écrire le paiement de la dette reprise'}
            </button>
          </div>
        </>
      )}
    </>
  )
}
