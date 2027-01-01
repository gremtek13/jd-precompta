import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import ChampNombre from '../../components/ChampNombre'
import { supabase } from '../../lib/supabase'
import { REMISES_DES_LIGNES_PREVUES, lectureAvecSaRemise } from '../../lib/remiseParLigne'
import { aujourdHuiAParis, formatDate, formatMoney } from '../../lib/format'
import { lireTout } from '../../lib/lectureComplete'
import {
  LIBELLE_MOTIF_CONTRE_PASSATION, LIBELLE_MOTIF_CONTRE_PASSATION_CLIENT, LIBELLE_NOTE_DECLARATION, LIBELLE_NOTE_DECLARATION_CLIENT,
} from '../../lib/droitsAcces'
import { pourLEspace, pourLEspaceSiTexte, refusDUnGesteDesVentes, type EspaceVentes } from '../../lib/espaceVentes'
import type { LectureComplete } from '../../lib/lectureComplete'
import BandeauLecturePartielle, { type AccordLecture } from '../../components/BandeauLecturePartielle'
import {
  ANNEES_ILLISIBLES, ETATS_DECLARANTS, FRONTIERE_JUGEE_PAR_LA_BASE, MOYENS_ENCAISSEMENT, mouvementJugeParLaBase, RATTACHEMENT_APRES_LA_FRONTIERE,
  REFUS_DECLARATION, centimesExacts, rattachableApresLaFrontiere,
  contrePassationDe, debitObligatoire, debitsCitables, echeanceDeDeclaration, encaissementsDeclares, frontiereJugeeParLaBase,
  inclassableApresContrePassation, inclassableApresEnregistrement, moyenSansCredit, moyensOfferts, obligationEncaissee,
  paireNonDeclaree, partsEncaissees, phraseDuPaiementAvantLaFacture,
  piecesJumelles, plateformeAcceptee, plateformeDeLaDeclaration, propositionsEncaissement, refusContrePassationAvantLaDate,
  refusContrePassationSansIssue, refusContrePassationVente, refusDeLaFacture, refusDeclaration, refusEnregistrementVente,
  refusRetraitVente, repartitionProposee, resteAEncaisserDeLaReprise, resteAEncaisserVente,
  type ContexteFacture, type ContexteVente, type DeclarationLue, type EncaissementLu, type EtatObligationEncaissee, type ExemplaireLu,
  type EvenementSuperpdpLu, type FactureDuDossier, type LigneDeFacture, type MouvementPropose, type PartLue, type PieceLue,
  type RepriseDeLaFacture, type ResteDuTaux, type SaisieEncaissement, type TransmissionLue, type TransmissionPourDeclaration,
} from '../../lib/encaissementsFactures'
import {
  PAIRE_DECLAREE_AILLEURS, PAIRE_NON_DECLAREE, REGLES_D_UN_MONTANT_ENCAISSE, lireMontantSaisi, montantPourSaisie, partsEnMots, tauxAffiche,
} from '../../lib/encaissementsAffichage'
import { manqueDuCredit, montantSurLeCredit } from '../../lib/mouvementsDesVentes'
import { lireConnexionPlateforme, type ConnexionPlateformeVue } from '../../lib/receptionPlateforme'
import {
  COLONNES_STATUT_LU, CONSEQUENCE_ANNULATION, auteurDuStatut, classeStatutLu, estUneAnnulation, horodatageTelQuEcrit,
  libelleStatutLu, montantsTelsQuEcrits, statutsDeLaFacture, verificationAvantDeclaration, type StatutLu,
} from '../../lib/statutsLus'
import { releverEtNommer, type ResultatReleve } from '../../lib/releveStatuts'
import BilanReleveStatuts from './BilanReleveStatuts'
import { AUCUN_PAIEMENT_PAR_LA_CAISSE, paiementsDesPieces, type LignePayante, type PartReglee } from '../../lib/rattachement'
import type {
  EncaissementFacture, ExerciceValide, FactureEmise, FactureSuperpdpEvent, Piece, StatutTva, TransmissionEncaissement,
  TransmissionFacture,
} from '../../lib/types'
import {
  ACCES_SANS_OBJET, PAR_LE_CLIENT, TITRES_PAR_LE_CLIENT, estLeClient, type AccesDuDossier,
} from '../../lib/auteursVentes'
import { CAISSE_EXPORTEE } from '../../lib/caisse'
import { lireLaCaisse } from '../../lib/caisseLecture'
import { lireLaRepriseDeLaCaisse } from '../../lib/caisseDuDossierLecture'
import { estUneFactureReprise } from '../../lib/facturesReprises'
import { lireLaRepriseDeLaFacture, reprisesAuClientPrevues } from '../../lib/reprisesAuClient'
import {
  caisseDeLaFenetre, contrePassationPourLaCaisse, PERMIS_PAR_LA_CAISSE, retenuParLaCaisse, retraitPourLaCaisse,
  type CaisseDeLaFenetre,
  type JugementDeLaCaisse,
} from '../../lib/caisseDesEncaissements'
import { useDerniereLecture } from '../../lib/derniereLecture'
import { useFocusDeLaFenetre } from '../../lib/focusApresGeste'
import { saisieDiffere } from '../../lib/clavierDesFenetres'
import { estUneCoupureDuReseau } from '../../lib/coupureDuReseau'
import { messageErreur } from '../../lib/messageErreur'
// Les refus du module redisent ceux de la base à l'octet (« 5000,00 € ») ; à l'écran, leurs montants au format de l'application.
import { montantsAuFormatDeLApplication } from '../../lib/montantsDesRefus'

// QUI REGARDE (espace client, étape P4a) : le cabinet, qui porte les deux droits (`gere_la_banque` en base) ; ou le client
// « Ventes », avec ou sans « Banque » sur la société affichée. Les mêmes gestes, par les mêmes fonctions (P2 les lui
// ouvre) ; mais sans « Banque », la fenêtre ne lit ni le relevé ni ce qui en dépend — la base les lui refuse, et une
// lecture que la RLS refuse rend ZÉRO ligne, sans erreur : « aucun mouvement ne se propose » serait une affirmation fausse
// (conception, §5.4). Elle le DIT, et l'encaissement s'enregistre sans mouvement.
// Le cabinet reçoit de l'onglet les ACCÈS du dossier (étape P4c) : il dit « par le client » de ce que le client a fait, sur
// une liste lue en entier seulement (lib/auteursVentes.ts). Le client, lui, n'en lit aucun et rien ne s'y dit.
// Le cabinet reçoit aussi le compte de la caisse DU PLAN du dossier (la relecture de la caisse du 31/10/2026 ;
// lib/caisseDesEncaissements.ts) : retirer, ou contre-passer sans mouvement, l'encaissement en espèces d'une facture source
// se juge sur la caisse rejouée, avant le clic — jamais sur un 53 deviné. Le client ne lit pas la caisse : la base la juge.
type QuiRegarde = { espace: 'cabinet'; acces: AccesDuDossier; compteCaisse: string } | { espace: 'client'; banque: boolean }

type Props = QuiRegarde & {
  dossierId: string
  // La facture ouverte : la fenêtre la relit, et n'en montre que l'en-tête avant sa lecture.
  facture: Pick<FactureEmise, 'id' | 'numero' | 'tiers_nom' | 'date_emission' | 'montant_ttc'>
  // LE MOUVEMENT IMPOSÉ (ligne 28.65, chantier EC-Q3, étape VF5c) : la fiche d'un crédit de l'onglet Banque ouvre la fenêtre
  // sur une facture et sur CE mouvement — il ne se choisit pas, la saisie part de lui (sa date, ce qui reste à faire de
  // lui), et la base juge s'il peut le citer. Nul partout ailleurs : le choix d'hier, parmi les propositions. Sans valeur par
  // défaut, pour qu'aucun appel ne l'impose sans le dire.
  mouvementImpose: string | null
  // LA CONTRE-PASSATION IMPOSÉE (étape VF5d) : la fiche d'un débit de l'onglet Banque ouvre la fenêtre sur la facture
  // d'un encaissement — déclaré, ou, depuis l'étape VF5d2, jamais déclaré —, l'étape de SA contre-passation ouverte et CE
  // débit cité — il ne se choisit pas ; sa date est proposée et se corrige, le motif se saisit, et la base juge. Nulle
  // partout ailleurs, sans valeur par défaut.
  contrePassationImposee: ContrePassationImposee | null
  // Le statut de TVA du dossier aujourd'hui : l'obligation et l'échéance en dépendent, et la facture ne le fige pas.
  statutTva: StatutTva | null
  onClose: () => void
  // L'onglet relit ses encaissements : sa pastille doit dire ce que la fenêtre vient d'écrire.
  onUpdated: () => void
}

/** L'encaissement à contre-passer, et le débit que sa contre-passation cite (étape VF5d). */
export interface ContrePassationImposee {
  encaissementId: string
  ligneBancaireId: string
}

// Ce que la fenêtre ne lit PAS sans le droit « Banque » : rien ne s'en sert alors (aucune proposition, aucun mouvement
// désigné), et la lecture que la base refuserait n'est pas demandée.
function pasLue<T>(): Promise<LectureComplete<T>> {
  return Promise.resolve({ lignes: [], complete: true, motif: null })
}

// LES ENCAISSEMENTS D'UNE FACTURE ÉMISE (ligne 28.5, étapes d3 et d4) : ce que la facture doit déclarer, ce qui en reste
// à encaisser, les encaissements enregistrés et leur déclaration, la saisie d'un nouveau — rien d'autre ne part d'ici que
// vers la base. Le registre est écrit par quatre fonctions seulement : `enregistrer_encaissement` et `retirer_encaissement`
// (étape d1), `declarer_encaissement_hors_application` et `annuler_encaissement` (étape d4) ; ce qu'elles refuseraient se
// dit AVANT le clic, sous leurs mots, par le module d2 (encaissementsFactures.ts).
//
// LA DÉCLARATION SE FAIT HORS DE L'APPLICATION (décision du cabinet du 08/10/2026, Q2) : le cabinet ou le client saisit
// le statut « Encaissée » sur la plateforme qui a reçu la facture, et la fenêtre GARDE ce qui a été déclaré. Rien ne part
// d'ici vers une plateforme : la fenêtre dit ce qu'il faut y saisir, champ par champ, et inscrit ensuite que c'est fait.
// Une déclaration ne s'efface pas — la plateforme de l'administration ne dédoublonne pas, un statut déclaré deux fois
// est compté deux fois — : un encaissement déclaré ne se retire plus, il se CONTRE-PASSE, et la contre-passation se
// déclare à son tour.
//
// TOUT SE LIT EN ENTIER, ET RIEN NE SE PROPOSE SUR UNE LECTURE PARTIELLE : un encaissement manquant ferait dire un
// reste faux, un mouvement manquant laisserait proposer un virement déjà pris, une déclaration manquante laisserait
// retirer un encaissement déclaré ou le déclarer deux fois — et le premier clic écrirait sur cette base fausse (règle
// « lecture → formulaire → écriture »).
//
// UNE FACTURE SOURCE DE SA VENTE (ligne 28.65, chantier EC-Q3, étape VF5b) : la fenêtre juge par les fonctions de la vente
// du module (`refusEnregistrementVente`, `refusRetraitVente`, `refusContrePassationVente`, `propositionsEncaissement` et son
// contexte), qui rendent pour toute autre facture ce que rendaient celles d'hier. Elle lit pour cela ce qui classe les
// mouvements, les factures du dossier et leur source, les lignes des avoirs de la facture (le plafond net) et, au cabinet
// seul, les exercices validés : le client ne les lit pas (`exercices_valides`, `admin_du_dossier`), la frontière se dit
// alors jugée par la base (`ANNEES_ILLISIBLES`), jamais tenue pour vide. Une contre-passation d'une facture source peut
// citer le débit qui défait l'encaissement, avec « Banque » seulement ; le geste qui rendrait un mouvement inclassable se
// dit avant le clic, sans être refusé — la base l'admet.
//
// L'IMPAYÉ D'UN ENCAISSEMENT JAMAIS DÉCLARÉ (étape VF5d2 ; migration impaye_non_declare) : l'encaissement d'une facture
// source qui n'a jamais été déclaré se contre-passe aussi, en citant le débit qui l'a défait — le débit y est OBLIGATOIRE,
// et l'étape le dit avant le clic ; « Retirer » lui reste offert à côté (retirer efface le fait, contre-passer le garde).
// La contre-passation qui en naît ne se déclare pas, et la paire ne dit ni « à déclarer » ni échéance (`paireNonDeclaree`).

type LigneLue = LigneDeFacture & { id: string }
type TransmissionEcran = TransmissionLue & TransmissionPourDeclaration & Pick<TransmissionFacture, 'id' | 'cree_le'>
type EvenementEcran = EvenementSuperpdpLu & Pick<FactureSuperpdpEvent, 'id' | 'occurred_at'>
type EncaissementEcran = EncaissementLu & Pick<EncaissementFacture, 'date_encaissement' | 'moyen' | 'motif' | 'cree_le' | 'cree_par'>
type PartEcran = PartLue & { dossier_id: string }
type MouvementEcran = MouvementPropose & LignePayante
type ReglementEcran = PartReglee & { id: string }
// `statut` et `type_piece` : l'exemplaire unique et validé d'une facture que le virement mixte exige (étape VF5h).
type PieceEcran = PieceLue & Pick<Piece, 'tiers' | 'nom_fichier' | 'statut' | 'type_piece'>
type DeclarationEcran = DeclarationLue & Pick<TransmissionEncaissement, 'note' | 'cree_le' | 'cree_par'>
type ExerciceLu = Pick<ExerciceValide, 'dossier_id' | 'annee'>

interface Lu {
  // La facture et ses avoirs : un avoir réduit ce que le client doit encore — à l'écran seulement pour une facture qui n'est
  // pas source ; pour une facture source, la base plafonne aussi ses encaissements nets de ses avoirs validés (EC3-Q10).
  factures: FactureEmise[]
  // Les factures du DOSSIER, leur source comprise (étape VF5b) : celle de chaque encaissement qui cite un mouvement — ce
  // qu'un mouvement deviendrait se juge sur les encaissements de toutes les factures sources qui le citent.
  facturesDuDossier: FactureDuDossier[]
  // Les exercices validés du dossier, au cabinet ; `ANNEES_ILLISIBLES` pour le client, qui ne les lit pas (étape VF5b).
  anneesValidees: readonly number[] | typeof ANNEES_ILLISIBLES
  // Les lignes de la facture ET de ses avoirs : le plafond net d'une facture source se lit dans celles des avoirs.
  lignes: LigneLue[]
  transmissions: TransmissionEcran[]
  evenements: EvenementEcran[]
  encaissements: EncaissementEcran[]
  parts: PartEcran[]
  mouvements: MouvementEcran[]
  reglements: ReglementEcran[]
  pieces: PieceEcran[]
  // Les déclarations du DOSSIER (étape d4) : l'ensemble des déclarés décide du retrait, de la déclaration et de la
  // contre-passation.
  declarations: DeclarationEcran[]
  // Les statuts de LA facture lus sur la plateforme du client (étape d7) : un refus ou un rejet fait refuser
  // l'encaissement et sa déclaration, comme la base.
  statuts: StatutLu[]
  // La caisse du dossier (la relecture du 31/10/2026) : au cabinet, rejouée sur ses opérations et la reprise, lues avec le
  // reste, et sur le relevé, les encaissements et les factures ci-dessus ; une entrée pas lue en entier ne retient que les
  // gestes qui font sortir des espèces de la caisse — ce n'est pas un manque de la fenêtre. Au client, jugée par la base.
  caisse: CaisseDeLaFenetre
  // Ce que la facture REPRISE porte, rendu par `reprise_de_la_facture` (A8C-Q1, le drapeau `REPRISES_AU_CLIENT_PREVUES` levé)
  // au cabinet comme au client « Ventes » : la date de reprise, l'encaissé avant elle et ce que ses avoirs repris créditent.
  // Nul pour toute autre facture, ou le drapeau baissé : la facture reprise reste alors refusée (`REFUS_REPRISE_NON_LUE`).
  reprise: RepriseDeLaFacture | null
}

interface Manque {
  quoi: string
  accord: AccordLecture
  motif: string
  consequence: string
}

// Ce qu'une lecture partielle coûte : la fenêtre ne montre alors ni reste, ni formulaire.
const CONSEQUENCE = 'Rien n’est proposé : un reste ou une proposition bâtis sur une liste incomplète seraient faux. Rouvrez cette fenêtre.'
// Et celle des déclarations, qui décident de ce qui se retire, se déclare ou se contre-passe.
const CONSEQUENCE_DECLARATIONS = 'Rien n’est proposé — ni enregistrer, ni retirer, ni déclarer, ni contre-passer : un '
  + 'encaissement déclaré qu’on ne verrait pas se retirerait, ou se déclarerait une seconde fois, et l’administration le '
  + 'compterait deux fois. Rouvrez cette fenêtre.'
// Et celle des statuts lus sur la plateforme du client, qui disent un refus de l'acheteur.
const CONSEQUENCE_STATUTS = 'Rien n’est proposé — ni enregistrer, ni déclarer : un refus de l’acheteur qu’on ne verrait '
  + 'pas laisserait proposer l’encaissement ou la déclaration d’une facture refusée. Rouvrez cette fenêtre.'

// `compteCaisse` : celui du plan du dossier, au cabinet ; nul pour le client, qui ne lit pas la caisse.
async function lireDonnees(
  dossierId: string, factureId: string, espace: EspaceVentes, gereLaBanque: boolean, compteCaisse: string | null,
): Promise<{ lu: Lu; manques: Manque[] }> {
  const [
    factures, facturesDuDossier, exercices, transmissions, evenements, encaissements, parts, mouvements, reglements, pieces,
    declarations, statuts, lectureDeLaCaisse,
  ] = await Promise.all([
    lireTout<FactureEmise>((debut, fin) =>
      supabase.from('factures_emises').select('*', { count: 'exact' })
        .eq('dossier_id', dossierId).or(`id.eq.${factureId},facture_origine_id.eq.${factureId}`)
        .order('date_emission').order('id').range(debut, fin),
    ),
    // Les factures du dossier et leur source (étape VF5b), sous les policies de la liste de l'onglet.
    lireTout<FactureDuDossier>((debut, fin) =>
      supabase.from('factures_emises').select('id, dossier_id, numero, type, statut, facture_origine_id, source_de_la_vente', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ),
    // Les exercices validés : au cabinet seul (leur policy) ; le client ne les demande pas, la base juge la frontière.
    espace === 'cabinet' ? lireTout<ExerciceLu>((debut, fin) =>
      supabase.from('exercices_valides').select('dossier_id, annee', { count: 'exact' })
        .eq('dossier_id', dossierId).order('annee').order('dossier_id').range(debut, fin),
    ) : pasLue<ExerciceLu>(),
    lireTout<TransmissionEcran>((debut, fin) =>
      supabase.from('transmissions_factures').select('id, facture_id, canal, etat, hote, flux_id, cree_le', { count: 'exact' })
        .eq('facture_id', factureId).order('cree_le').order('id').range(debut, fin),
    ),
    lireTout<EvenementEcran>((debut, fin) =>
      supabase.from('facture_superpdp_events').select('id, facture_id, status_code, occurred_at', { count: 'exact' })
        .eq('facture_id', factureId).order('occurred_at').order('id').range(debut, fin),
    ),
    // Les encaissements et les parts du DOSSIER, retirés et annulations compris : un mouvement se juge sur tous les
    // encaissements qu'il justifie, de toutes les factures — le module filtre lui-même ceux de la facture.
    lireTout<EncaissementEcran>((debut, fin) =>
      supabase.from('encaissements_factures')
        .select('id, dossier_id, facture_id, date_encaissement, montant, moyen, ligne_bancaire_id, annule_id, motif, cree_par, cree_le, retire_le', { count: 'exact' })
        .eq('dossier_id', dossierId).order('date_encaissement').order('cree_le').order('id').range(debut, fin),
    ),
    lireTout<PartEcran>((debut, fin) =>
      supabase.from('encaissements_factures_taux').select('encaissement_id, dossier_id, taux, montant', { count: 'exact' })
        .eq('dossier_id', dossierId).order('encaissement_id').order('taux').range(debut, fin),
    ),
    // Le relevé, ses règlements groupés et les pièces qu'il paie : de quoi PROPOSER un mouvement, ce qui demande « Banque ».
    gereLaBanque ? lireTout<MouvementEcran>((debut, fin) =>
      // Tout ce qui CLASSE un mouvement (étape VF5b) : un encaissement d'une facture source ne cite qu'un mouvement libre.
      supabase.from('lignes_bancaires')
        .select('id, dossier_id, date, montant, libelle, libelle_brut, statut, piece_id, reglement_groupe, prelevement_personnel, compte_bilan, emprunt_id, declaration_tva_id, cotisation_id, categorie_id, ventilee, encaissements_de_factures', { count: 'exact' })
        .eq('dossier_id', dossierId).order('date').order('id').range(debut, fin),
    ) : pasLue<MouvementEcran>(),
    gereLaBanque ? lireTout<ReglementEcran>((debut, fin) =>
      supabase.from('reglements_groupes').select('id, ligne_bancaire_id, piece_id, montant', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ) : pasLue<ReglementEcran>(),
    gereLaBanque ? lireTout<PieceEcran>((debut, fin) =>
      // `facture_id` : la désignation du cabinet, la première preuve du pont (VF1a) — sans elle, le PDF désigné exemplaire de la
      // facture ne serait pas vu comme sa pièce, et sa proposition de mouvement manquerait.
      supabase.from('pieces').select('id, dossier_id, flux_hote, flux_id, superpdp_invoice_id, identite_numero, identite_siren_vendeur, identite_date, identite_nature, facture_id, tiers, nom_fichier, statut, type_piece', { count: 'exact' })
        .eq('dossier_id', dossierId).order('id').range(debut, fin),
    ) : pasLue<PieceEcran>(),
    // Les déclarations du DOSSIER, échouées et rejetées comprises : le module décide lui-même de ce qui compte.
    lireTout<DeclarationEcran>((debut, fin) =>
      supabase.from('transmissions_encaissements')
        .select('id, dossier_id, encaissement_id, facture_id, canal, hote, etat, note, cree_par, cree_le', { count: 'exact' })
        .eq('dossier_id', dossierId).order('cree_le').order('id').range(debut, fin),
    ),
    // Les statuts de la facture, tri TOTAL : un relevé en écrit plusieurs dans la même milliseconde.
    lireTout<StatutLu>((debut, fin) =>
      supabase.from('statuts_factures_recus').select(COLONNES_STATUT_LU, { count: 'exact' })
        .eq('dossier_id', dossierId).eq('facture_id', factureId).order('lu_le').order('id').range(debut, fin),
    ),
    // La caisse et la reprise (la relecture du 31/10/2026), au cabinet seul : leurs policies ne s'ouvrent qu'à lui, et une
    // lecture refusée rendrait zéro ligne sans erreur. Elles ne rejettent jamais ; le drapeau baissé, aucun appel au réseau
    // (`lireLaCaisse`), et la reprise n'est pas demandée.
    compteCaisse === null ? Promise.resolve(null) : lireLaCaisse(dossierId).then(async (caisse) => ({
      caisse, reprise: await lireLaRepriseDeLaCaisse(dossierId, caisse.enBase),
    })),
  ])
  // Les lignes de la facture ET de ses avoirs, une fois ceux-ci lus : celles des avoirs portent le plafond net d'une facture
  // source (étape VF5b). Celles de la facture toujours, même si la lecture de ses avoirs n'est pas revenue en entier.
  // Leur remise (RL5), nommée `REMISES_DES_LIGNES_PREVUES` levé seulement : le reste à encaisser se compte net d'elle, et une
  // ligne rendue sans elle rend la lecture incomplète.
  const lignes = await lireTout<LigneLue>((debut, fin) =>
    (REMISES_DES_LIGNES_PREVUES
      ? supabase.from('facture_lignes').select('id, facture_id, ordre, designation, quantite, prix_unitaire_ht, taux_tva, remise_centimes', { count: 'exact' })
      : supabase.from('facture_lignes').select('id, facture_id, ordre, designation, quantite, prix_unitaire_ht, taux_tva', { count: 'exact' }))
      .in('facture_id', [...new Set([factureId, ...factures.lignes.map((f) => f.id)])])
      .order('facture_id').order('ordre').order('id').range(debut, fin),
  ).then((lu) => lectureAvecSaRemise(lu, REMISES_DES_LIGNES_PREVUES))

  // Ce que porte une facture REPRISE (A8C-Q1), une fois la facture lue : la fonction de la base, au cabinet comme au client
  // « Ventes » — le registre des reprises ne s'ouvre qu'au cabinet. Le drapeau baissé, rien n'est demandé.
  const ouverte = factures.lignes.find((f) => f.id === factureId)
  const lectureDeLaReprise = reprisesAuClientPrevues() && ouverte && estUneFactureReprise(ouverte)
    ? await lireLaRepriseDeLaFacture(factureId,
      supabase.rpc('reprise_de_la_facture', { p_dossier_id: dossierId, p_facture_id: factureId }))
    : null

  const manques: Manque[] = []
  // Chaque drapeau lu nommément : un drapeau jeté laisserait le bandeau éteint sur une lecture tronquée.
  const noter = (quoi: string, accord: AccordLecture, complete: boolean, motif: string | null, consequence = CONSEQUENCE) => {
    if (!complete) manques.push({ quoi, accord, motif: motif ?? 'lecture incomplète', consequence })
  }
  noter('La facture et ses avoirs', 'lus', factures.complete, factures.motif)
  noter('Les lignes de la facture et de ses avoirs', 'lues', lignes.complete, lignes.motif)
  noter('Les factures du dossier', 'lues', facturesDuDossier.complete, facturesDuDossier.motif)
  noter('Les exercices validés du dossier', 'lus', exercices.complete, exercices.motif)
  noter('Les transmissions de la facture', 'lues', transmissions.complete, transmissions.motif)
  noter('L’historique de Super PDP', 'lu', evenements.complete, evenements.motif)
  noter('Les encaissements du dossier', 'lus', encaissements.complete, encaissements.motif)
  noter('La répartition des encaissements', 'lue', parts.complete, parts.motif)
  noter('Les mouvements du relevé', 'lus', mouvements.complete, mouvements.motif)
  noter('Les règlements groupés', 'lus', reglements.complete, reglements.motif)
  noter('Les pièces du dossier', 'lues', pieces.complete, pieces.motif)
  noter('Les déclarations des encaissements', 'lues', declarations.complete, declarations.motif, CONSEQUENCE_DECLARATIONS)
  noter(pourLEspace(espace, 'Les statuts lus sur la plateforme du client'), 'lus', statuts.complete, statuts.motif, CONSEQUENCE_STATUTS)
  if (lectureDeLaReprise?.etat === 'illisible') {
    manques.push({ quoi: 'Ce que la facture reprise portait avant la reprise', accord: 'lu', motif: lectureDeLaReprise.motif, consequence: CONSEQUENCE })
  }
  return {
    lu: {
      factures: factures.lignes, facturesDuDossier: facturesDuDossier.lignes,
      anneesValidees: espace === 'cabinet' ? exercices.lignes.map((x) => x.annee) : ANNEES_ILLISIBLES,
      lignes: lignes.lignes, transmissions: transmissions.lignes, evenements: evenements.lignes,
      encaissements: encaissements.lignes, parts: parts.lignes, mouvements: mouvements.lignes, reglements: reglements.lignes,
      pieces: pieces.lignes, declarations: declarations.lignes, statuts: statuts.lignes,
      // Le relevé, les encaissements et les factures sont ceux de la fenêtre : lus en partie, un manque ci-dessus retient tout.
      caisse: compteCaisse === null || lectureDeLaCaisse === null
        ? caisseDeLaFenetre({ espace: 'client', caisseEnBase: CAISSE_EXPORTEE })
        : caisseDeLaFenetre({
          espace: 'cabinet', dossierId, compteCaisse, caisse: lectureDeLaCaisse.caisse, reprise: lectureDeLaCaisse.reprise,
          mouvements: mouvements.lignes, encaissements: encaissements.lignes, factures: facturesDuDossier.lignes,
        }),
      reprise: lectureDeLaReprise?.etat === 'lue' ? lectureDeLaReprise.reprise : null,
    },
    manques,
  }
}

interface Formulaire {
  date: string
  montant: string
  moyen: string
  ligneBancaireId: string | null
  // Une part par taux de la facture, dans l'ordre du reste (le taux le plus fort d'abord) : c'est l'ordre de la saisie,
  // que la base suit pour dire la première part en excès.
  parts: { taux: number; montant: string }[]
}

// Les centimes d'un montant tapé, s'il en est un, positif et au centime ; null sinon.
function centimesDuTexte(texte: string): number | null {
  const n = lireMontantSaisi(texte)
  if (n == null || Number.isNaN(n)) return null
  const c = centimesExacts(n)
  return c != null && c > 0 ? c : null
}

function partsProposees(montantCentimes: number | null, parTaux: readonly ResteDuTaux[]): Formulaire['parts'] {
  const proposees = montantCentimes == null ? null : repartitionProposee(montantCentimes, parTaux)
  return parTaux.map((t) => {
    const p = proposees?.find((x) => x.taux === t.taux)
    return { taux: t.taux, montant: p ? montantPourSaisie(p.centimes) : '' }
  })
}

// Le moyen n'est JAMAIS proposé : c'est le cabinet qui sait comment le client a payé, et la date à retenir en dépend.
function formulaireVierge(parTaux: readonly ResteDuTaux[], resteCentimes: number): Formulaire {
  const montant = resteCentimes > 0 ? resteCentimes : null
  return {
    date: '', montant: montant == null ? '' : montantPourSaisie(montant), moyen: '', ligneBancaireId: null,
    parts: partsProposees(montant, parTaux),
  }
}

// Ce qu'une facture source demande de lire de plus (étape VF5b), tel que la lecture l'a rendu.
function venteDe(lu: Pick<Lu, 'anneesValidees' | 'facturesDuDossier'>): ContexteVente {
  return { anneesValidees: lu.anneesValidees, factures: lu.facturesDuDossier }
}

// CE QUE LA CAISSE DIT D'UN GESTE (la relecture du 31/10/2026 ; lib/caisseDesEncaissements.ts) : le même jugement pour le
// bouton qu'il grise et pour le geste qu'il retient — retirer l'encaissement, ou le contre-passer TEL QUE L'ÉTAPE LE SAISIT (sa
// date, le débit qu'il cite ou non). La garde de la caisse est différée à la fin de la transaction : sans eux, son refus
// n'arrivait qu'après le clic.
function caisseDuRetrait(lu: Lu, e: EncaissementEcran): JugementDeLaCaisse {
  return retraitPourLaCaisse(lu.caisse, e, { encaissements: lu.encaissements, factures: lu.facturesDuDossier })
}

function caisseDeLaContrePassation(
  lu: Lu, e: EncaissementEcran, etape: Pick<Extract<Etape, { type: 'contre-passer' }>, 'date' | 'ligneBancaireId'>,
): JugementDeLaCaisse {
  return contrePassationPourLaCaisse(lu.caisse, e, etape.date === '' ? null : etape.date, etape.ligneBancaireId,
    { encaissements: lu.encaissements, factures: lu.facturesDuDossier })
}

// Les pièces désignées du dossier (étape VF1), lues avec le relevé, sous « Banque » : le virement mixte (étape VF5h) se juge
// sur l'exemplaire unique et validé d'une facture qui n'est pas source — ce qu'un mouvement cité deviendrait, et ce qu'il
// paie déjà.
function exemplairesDe(lu: Pick<Lu, 'pieces'>): ExemplaireLu[] {
  return lu.pieces.flatMap((p) => (p.facture_id == null ? []
    : [{ id: p.id, dossier_id: p.dossier_id, facture_id: p.facture_id, statut: p.statut, type_piece: p.type_piece }]))
}

function contexteDe(dossierId: string, factureId: string, lu: Lu): ContexteFacture | null {
  const facture = lu.factures.find((f) => f.id === factureId)
  if (!facture) return null
  return {
    dossierId, facture, lignes: lu.lignes, transmissions: lu.transmissions, evenementsSuperpdp: lu.evenements,
    statutsRecus: lu.statuts, encaissements: lu.encaissements, parts: lu.parts,
    ...(lu.reprise ? { reprise: lu.reprise } : {}),
  }
}

// Ce qui reste à encaisser, comme la base le juge : d'une facture reprise dont la reprise est lue (A8C-Q1), net de
// l'encaissé avant elle et de ses avoirs repris ; de toute autre facture — et d'une reprise non lue, que le module refuse
// alors (`REFUS_REPRISE_NON_LUE`) —, le reste d'hier.
function resteDe(c: ContexteFacture, lu: Lu) {
  return estUneFactureReprise(c.facture) && c.reprise != null
    ? resteAEncaisserDeLaReprise(c, venteDe(lu), c.reprise)
    : resteAEncaisserVente(c, venteDe(lu))
}

// Ce que le formulaire envoie, tel que le module et la base le jugent. Une part laissée vide ne part pas : la base veut
// des parts positives, et un taux sans part n'en reçoit rien.
function saisieDe(f: Formulaire): SaisieEncaissement {
  return {
    date: f.date === '' ? null : f.date,
    montant: lireMontantSaisi(f.montant),
    moyen: f.moyen === '' ? null : f.moyen,
    ligneBancaireId: f.ligneBancaireId,
    repartition: f.parts.filter((p) => p.montant.trim() !== '')
      .map((p) => ({ taux: p.taux, montant: lireMontantSaisi(p.montant) ?? Number.NaN })),
  }
}

// Le formulaire neuf sur un mouvement IMPOSÉ (étape VF5c) : ce mouvement, sa date, et le montant que propose le module —
// le reste de la facture, borné par ce qui reste à faire du crédit (lib/mouvementsDesVentes.ts, `montantSurLeCredit`). Le
// moyen n'est pas proposé, ni ici ni ailleurs. Un mouvement que la fenêtre n'a pas lu reste imposé : la saisie le cite, et
// le refus de la base le dit avant le clic.
function formulaireSurLeMouvement(parTaux: readonly ResteDuTaux[], resteCentimes: number, lu: Lu, ligneBancaireId: string): Formulaire {
  const m = lu.mouvements.find((x) => x.id === ligneBancaireId)
  if (!m) return { ...formulaireVierge(parTaux, resteCentimes), ligneBancaireId }
  const centimes = resteCentimes > 0 ? montantSurLeCredit(resteCentimes, manqueDuCredit(m, lu.encaissements, venteDe(lu))) : null
  return {
    date: m.date, montant: centimes == null ? '' : montantPourSaisie(centimes), moyen: '', ligneBancaireId,
    parts: partsProposees(centimes, parTaux),
  }
}

// UNE LECTURE QUI LÈVE (relecture adverse du 12/12/2026) : `lireTout` rejette quand sa requête lève au lieu de rendre son erreur.
// La première lecture restait alors « Chargement… » pour toujours ; la relecture d'après un geste levait DANS le geste, qui disait
// « n'a pas pu être enregistré » d'un encaissement écrit, gardait l'état d'avant — sa saisie et ses boutons offerts — et ne faisait
// pas relire l'onglet. Elle devient un manque comme un autre : rien n'est offert, le bandeau dit pourquoi.
async function lireDonneesSansRejet(
  dossierId: string, factureId: string, espace: EspaceVentes, gereLaBanque: boolean, compteCaisse: string | null,
): Promise<{ lu: Lu; manques: Manque[] } | { lu: null; manques: Manque[] }> {
  try {
    return await lireDonnees(dossierId, factureId, espace, gereLaBanque, compteCaisse)
  } catch (erreur) {
    return {
      lu: null,
      manques: [{
        quoi: 'Le registre de la facture', accord: 'lu', motif: messageErreur(erreur, 'lecture interrompue'),
        consequence: CONSEQUENCE_DECLARATIONS,
      }],
    }
  }
}

// Ce qu'une lecture donne à la fenêtre : rien sur une lecture partielle, et le formulaire neuf qu'elle permet — `undefined`
// quand elle n'en permet aucun (lecture partielle), `null` quand la facture n'a pas été retrouvée.
function etatLu(r: { lu: Lu | null; manques: Manque[] }, dossierId: string, factureId: string, mouvementImpose: string | null): {
  manques: Manque[]; lu: Lu | null; formulaire: Formulaire | null | undefined
} {
  if (r.manques.length > 0 || r.lu === null) return { manques: r.manques, lu: null, formulaire: undefined }
  const c = contexteDe(dossierId, factureId, r.lu)
  const reste = c ? resteDe(c, r.lu) : null
  if (!reste) return { manques: [], lu: r.lu, formulaire: null }
  return {
    manques: [],
    lu: r.lu,
    formulaire: mouvementImpose === null
      ? formulaireVierge(reste.parTaux, reste.resteCentimes)
      : formulaireSurLeMouvement(reste.parTaux, reste.resteCentimes, r.lu, mouvementImpose),
  }
}

const libelleMoyen = (moyen: string) => MOYENS_ENCAISSEMENT.find((m) => m.moyen === moyen)?.libelle ?? moyen
const libelleMouvement = (m: Pick<MouvementEcran, 'date' | 'libelle'> | undefined) =>
  (m ? `${formatDate(m.date)} · ${m.libelle}` : '—')

// L'ÉTAPE OUVERTE SOUS LA LISTE (étape d4) : la déclaration hors application d'un encaissement — ou d'une
// contre-passation —, ou la contre-passation d'un encaissement déclaré. Une seule à la fois, désignée par l'IDENTIFIANT
// de l'encaissement : elle se juge sur la ligne relue, jamais sur celle du clic.
// La contre-passation d'un encaissement d'une facture SOURCE peut citer le débit qui le défait (étape VF5b) : nul sinon ;
// celle d'un encaissement de facture source jamais déclaré le cite toujours (étape VF5d2).
type Etape =
  | { type: 'declarer'; encaissementId: string; note: string }
  | { type: 'contre-passer'; encaissementId: string; date: string; motif: string; ligneBancaireId: string | null }

// L'étape de la contre-passation imposée par la fiche d'un débit (étape VF5d) : ce débit cité, sa date proposée — vide
// s'il n'a pas été lu ici, et le refus de la base le dit avant le clic —, le motif à saisir.
function etapeImposee(lu: Pick<Lu, 'mouvements'>, encaissementId: string, ligneBancaireId: string): Etape {
  const debit = lu.mouvements.find((m) => m.id === ligneBancaireId)
  return { type: 'contre-passer', encaissementId, date: debit?.date ?? '', motif: '', ligneBancaireId }
}

// L'obligation sous laquelle « Déclaré sur la plateforme » s'offre : sans objet, à préciser ou refusée, rien ne se
// déclare d'ici, et la fenêtre dit pourquoi.
const DECLARATION_OFFERTE: readonly EtatObligationEncaissee[] = ['due', 'facultative']

// Une note faite de blancs n'est pas une note : elle part nulle, comme la base la tiendrait.
const noteEnvoyee = (note: string) => (note.trim() === '' ? null : note)

// La déclaration ACTIVE d'un encaissement — partie sans issue connue, déposée ou acceptée —, s'il en a une : la base
// n'en admet qu'une.
function declarationActive(declarations: readonly DeclarationEcran[], encaissementId: string): DeclarationEcran | undefined {
  return declarations.find((d) => d.encaissement_id === encaissementId && ETATS_DECLARANTS.includes(d.etat))
}

const MANIERE: Record<DeclarationEcran['canal'], string> = {
  manuel: 'à la main',
  plateforme: 'par l’API de la plateforme du client',
  superpdp: 'par Super PDP',
}

// Les parts d'un encaissement, en centimes, du taux le plus fort au plus faible — l'ordre du reste par taux.
function partsDeLEncaissement(parts: readonly PartLue[], encaissementId: string) {
  return parts.filter((p) => p.encaissement_id === encaissementId)
    .map((p) => ({ taux: p.taux, centimes: Math.round(p.montant * 100) }))
    .sort((a, b) => b.taux - a.taux)
}

const messageDeclaration = (cle: (typeof REFUS_DECLARATION)[number]['cle']) =>
  (REFUS_DECLARATION.find((r) => r.cle === cle) as (typeof REFUS_DECLARATION)[number]).modele

export default function EncaissementsFactureModal(props: Props) {
  const commencerLireConnexion = useDerniereLecture()
  const commencerLire = useDerniereLecture()
  const { dossierId, facture: factureOuverte, statutTva, onClose, onUpdated, espace, mouvementImpose, contrePassationImposee } = props
  // La contre-passation imposée, par ses identifiants : la première lecture en dépend, pas de l'objet qui les porte.
  const encaissementImpose = contrePassationImposee?.encaissementId ?? null
  const debitImpose = contrePassationImposee?.ligneBancaireId ?? null
  // Le droit « Banque » de qui regarde : le cabinet le porte toujours ; le client, selon la société affichée.
  const gereLaBanque = props.espace === 'cabinet' || props.banque
  // Qui est le client : au cabinet seulement, sur les accès que l'onglet a lus ; le client n'en lit aucun.
  const acces = props.espace === 'cabinet' ? props.acces : ACCES_SANS_OBJET
  // Le compte de la caisse du plan : au cabinet seulement, qui lit la caisse ; le client ne la lit pas.
  const compteCaisse = props.espace === 'cabinet' ? props.compteCaisse : null
  const dire = (texte: string) => montantsAuFormatDeLApplication(pourLEspace(espace, texte))
  const [lu, setLu] = useState<Lu | null>(null)
  const [manques, setManques] = useState<Manque[]>([])
  const [formulaire, setFormulaire] = useState<Formulaire | null>(null)
  const [etape, setEtape] = useState<Etape | null>(null)
  // Ce que la lecture a PROPOSÉ (la date, le montant, la répartition du reste) et l'étape telle qu'elle s'est ouverte : la saisie
  // modifiée se juge contre eux, jamais contre le vide — rien n'est perdu tant que rien n'a été tapé (FEN-Q1 : Échap posait la
  // question dès l'ouverture, le banc des fenêtres, 02/12/2026).
  const [formulairePropose, setFormulairePropose] = useState<Formulaire | null>(null)
  const cleEtape = etape === null ? null : `${etape.type}:${etape.encaissementId}`
  const [etapeOuverte, setEtapeOuverte] = useState<{ cle: string; etape: Etape } | null>(null)
  // L'état d'un rendu précédent, ajusté pendant le rendu (le motif que React documente) : une étape neuve devient la référence.
  if (cleEtape !== (etapeOuverte?.cle ?? null)) setEtapeOuverte(etape === null || cleEtape === null ? null : { cle: cleEtape, etape })
  const formulaireModifie = formulaire !== null && saisieDiffere(formulaire, formulairePropose)
  const etapeModifiee = etape !== null && etapeOuverte !== null && etapeOuverte.cle === cleEtape && saisieDiffere(etape, etapeOuverte.etape)
  const [enCours, setEnCours] = useState<string | null>(null)
  // Le focus, Tab et Échap de la fenêtre (FEN-Q1 : lib/focusApresGeste.ts, lib/clavierDesFenetres.ts).
  const fenetre = useFocusDeLaFenetre<HTMLDivElement>({
    fermer: onClose,
    enCours: enCours != null,
    saisieModifiee: formulaireModifie ? "l'encaissement en cours de saisie" : etapeModifiee ? dire('la déclaration ou la contre-passation en cours de saisie') : null,
  })
  const [erreur, setErreur] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  // La connexion à la plateforme du client, lue en base (aucun appel à la plateforme) : elle dit si les statuts ont été
  // relevés jusqu'au bout, et quand. `undefined` tant qu'elle n'est pas lue, ou quand sa lecture a échoué.
  const [connexion, setConnexion] = useState<ConnexionPlateformeVue | null | undefined>(undefined)
  const [connexionErreur, setConnexionErreur] = useState<string | null>(null)
  const [resultatReleve, setResultatReleve] = useState<ResultatReleve | null>(null)

  // `vider` : le formulaire repart de ce qui vient d'être lu — à l'ouverture, et après un geste réussi, quand le reste
  // et les propositions ont changé. Après un refus de la base, la saisie reste, pour qu'on la corrige.
  async function lire(vider: boolean) {
    const courante = commencerLire()
    const etat = etatLu(await lireDonneesSansRejet(dossierId, factureOuverte.id, espace, gereLaBanque, compteCaisse), dossierId, factureOuverte.id, mouvementImpose)
    if (!courante()) return
    setManques(etat.manques)
    setLu(etat.lu)
    if (vider && etat.formulaire !== undefined) {
      setFormulaire(etat.formulaire)
      setFormulairePropose(etat.formulaire)
    }
  }

  // La première lecture. Rien ne la devance : la fenêtre est clée par facture dans l'onglet, et ses gestes attendent
  // qu'un formulaire existe. Une fenêtre fermée avant la réponse ne l'écrit pas.
  useEffect(() => {
    let fermee = false
    lireDonneesSansRejet(dossierId, factureOuverte.id, espace, gereLaBanque, compteCaisse).then((r) => {
      if (fermee) return
      const etat = etatLu(r, dossierId, factureOuverte.id, mouvementImpose)
      setManques(etat.manques)
      setLu(etat.lu)
      if (etat.formulaire !== undefined) {
        setFormulaire(etat.formulaire)
        setFormulairePropose(etat.formulaire)
      }
      // Imposée par la fiche d'un débit : son étape s'ouvre, une fois, sur ce qui vient d'être lu en entier.
      if (etat.lu && encaissementImpose !== null && debitImpose !== null) setEtape(etapeImposee(etat.lu, encaissementImpose, debitImpose))
    })
    lireConnexionPlateforme(dossierId).then((r) => {
      if (fermee) return
      setConnexion(r.erreur === null ? r.donnees.connexion : undefined)
      setConnexionErreur(r.erreur)
    })
    return () => { fermee = true }
  }, [dossierId, factureOuverte.id, espace, gereLaBanque, compteCaisse, mouvementImpose, encaissementImpose, debitImpose])

  async function lireConnexion() {
    const courante = commencerLireConnexion()
    const r = await lireConnexionPlateforme(dossierId)
    if (!courante()) return
    setConnexion(r.erreur === null ? r.donnees.connexion : undefined)
    setConnexionErreur(r.erreur)
  }

  // UN SEUL VERROU pour les cinq gestes de la fenêtre — le relevé des statuts compris —, posé avant le `try` et relâché dans le `finally`, APRÈS la
  // relecture : un clic pendant qu'elle court repartirait d'un état qu'on n'a pas encore vu. Deux clics sur
  // « Enregistrer » enregistreraient deux fois le même argent — la base le plafonne, pas un paiement partiel répété.
  const verrou = useRef(false)

  const aujourdHui = aujourdHuiAParis()
  const contexte = lu ? contexteDe(dossierId, factureOuverte.id, lu) : null
  const facture = lu?.factures.find((f) => f.id === factureOuverte.id) ?? factureOuverte
  const nature = `la facture ${facture.numero ?? ''} (${facture.tiers_nom})`

  async function enregistrer() {
    // Ce que la base refuserait a déjà grisé le bouton : un clic n'arrive ici que sur une saisie qu'elle accepterait.
    if (verrou.current || !contexte || !lu || !formulaire) return
    const saisie = saisieDe(formulaire)
    verrou.current = true
    setEnCours('enregistrer')
    setErreur(null)
    setMessage(null)
    try {
      const { error } = await supabase.rpc('enregistrer_encaissement', {
        p_dossier_id: dossierId,
        p_facture_id: facture.id,
        p_date: saisie.date,
        p_montant: saisie.montant,
        p_moyen: saisie.moyen,
        p_ligne_bancaire_id: saisie.ligneBancaireId,
        // Dans l'ordre de la saisie : la base dit la première part qui dépasse son taux.
        p_repartition: saisie.repartition.map((p) => ({ taux: p.taux, montant: p.montant })),
      })
      if (error) setErreur(refusDUnGesteDesVentes(error, 'L’encaissement n’a pas pu être enregistré.'))
      else setMessage(`Encaissement enregistré : ${formatMoney(saisie.montant)} le ${formatDate(saisie.date as string)}.`)
      // Dans tous les cas : un refus arrivé après le clic est une écriture concurrente, que la relecture montre. Une réponse
      // PERDUE (connexion coupée) vide la saisie comme un succès : l'encaissement a peut-être été écrit, et la saisie gardée telle
      // qu'elle était partie, le bouton offert, l'enregistrerait une seconde fois — un paiement partiel, que rien ne plafonne
      // (relecture adverse du 12/12/2026). Relue en entier, la saisie repart du reste relu ; lue en partie, rien n'est offert.
      await lire(!error || estUneCoupureDuReseau(error))
      onUpdated()
    } catch (err) {
      setErreur(refusDUnGesteDesVentes(err, 'L’encaissement n’a pas pu être enregistré.'))
    } finally {
      setEnCours(null)
      verrou.current = false
    }
  }

  // LE RETRAIT D'UN ENCAISSEMENT JAMAIS DÉCLARÉ : il reste au registre, marqué retiré, et ne compte plus. La
  // confirmation nomme ce qui est retiré — la date, le montant, la facture.
  async function retirer(e: EncaissementEcran) {
    if (verrou.current || !lu) return
    if (refusRetraitVente(dossierId, e.id, lu.encaissements, encaissementsDeclares(lu.declarations), lu.mouvements, venteDe(lu))) return
    // La caisse : des espèces qui ont déjà servi, ou une caisse pas lue en entier, ont grisé le bouton.
    if (retenuParLaCaisse(caisseDuRetrait(lu, e))) return
    if (!window.confirm(
      `Retirer l’encaissement du ${formatDate(e.date_encaissement)} de ${formatMoney(e.montant)} sur ${nature} ?\n\n`
      + 'Il reste au registre, marqué retiré : il ne compte plus dans ce qui est encaissé, et ne se rétablit pas — '
      + 'un encaissement retiré par erreur se saisit de nouveau.',
    )) return
    verrou.current = true
    setEnCours(`retirer-${e.id}`)
    setErreur(null)
    setMessage(null)
    try {
      const { error } = await supabase.rpc('retirer_encaissement', { p_dossier_id: dossierId, p_encaissement_id: e.id })
      if (error) setErreur(refusDUnGesteDesVentes(error, 'L’encaissement n’a pas pu être retiré.'))
      else setMessage(`Encaissement du ${formatDate(e.date_encaissement)} retiré : il reste au registre, marqué retiré.`)
      await lire(!error)
      onUpdated()
    } catch (err) {
      setErreur(refusDUnGesteDesVentes(err, 'L’encaissement n’a pas pu être retiré.'))
    } finally {
      setEnCours(null)
      verrou.current = false
    }
  }

  // LA DÉCLARATION HORS APPLICATION : le cabinet inscrit qu'il a saisi le statut sur la plateforme. Elle ne s'efface
  // pas — un clic par erreur laisserait l'encaissement déclaré pour toujours, et ne se corrigerait que par une
  // contre-passation : la confirmation NOMME ce qui est déclaré, et le dit. Ce que la base refuserait a déjà grisé le
  // bouton de l'étape.
  async function declarer() {
    if (verrou.current || !lu || etape?.type !== 'declarer') return
    const e = lu.encaissements.find((x) => x.id === etape.encaissementId)
    if (!e) return
    const note = noteEnvoyee(etape.note)
    const hote = plateformeDeLaDeclaration(e, lu.declarations, lu.transmissions, lu.evenements) ?? '—'
    const dont = partsEnMots(partsDeLEncaissement(lu.parts, e.id))
    const contrePassation = e.annule_id != null
    const client = espace === 'client'
    if (!window.confirm(dire(
      `${client ? 'Tu déclares' : 'Vous déclarez'} avoir saisi sur ${hote} le statut « Encaissée » de ${nature} : `
      + (contrePassation
        ? `${formatMoney(e.montant)} décaissés le ${formatDate(e.date_encaissement)}, dont ${dont}, avec le motif d’annulation « ${e.motif ?? ''} ». `
        : `${formatMoney(e.montant)} encaissés le ${formatDate(e.date_encaissement)}, dont ${dont}. `)
      + 'Cette mention ne s’efface pas.\n\n'
      + `${client ? 'Ne confirme' : 'Ne confirmez'} qu’une fois le statut saisi sur la plateforme : une déclaration inscrite ici ne se retire plus, et une `
      + 'erreur ne se corrige que par une contre-passation, déclarée à son tour.',
    ))) return
    verrou.current = true
    setEnCours('declarer')
    setErreur(null)
    setMessage(null)
    try {
      const { error } = await supabase.rpc('declarer_encaissement_hors_application', {
        p_dossier_id: dossierId, p_encaissement_id: e.id, p_note: note,
      })
      if (error) setErreur(refusDUnGesteDesVentes(error, 'La déclaration n’a pas pu être inscrite.'))
      else {
        setMessage(`Déclaration inscrite : ${contrePassation ? 'la contre-passation' : 'l’encaissement'} du `
          + `${formatDate(e.date_encaissement)} (${formatMoney(e.montant)}) est déclaré${contrePassation ? 'e' : ''} sur ${hote}.`)
        setEtape(null)
      }
      await lire(!error)
      onUpdated()
    } catch (err) {
      setErreur(refusDUnGesteDesVentes(err, 'La déclaration n’a pas pu être inscrite.'))
    } finally {
      setEnCours(null)
      verrou.current = false
    }
  }

  // LA CONTRE-PASSATION D'UN ENCAISSEMENT DÉCLARÉ : un encaissement de montant opposé, réparti comme lui, de même moyen,
  // qui porte son motif. La confirmation nomme ce qui sera écrit, et ce qui suit : la déclarer à son tour. Celle d'un
  // encaissement JAMAIS déclaré (étape VF5d2), qui cite toujours son débit, ne se déclare pas : la confirmation le dit.
  async function contrePasser() {
    if (verrou.current || !lu || etape?.type !== 'contre-passer') return
    const e = lu.encaissements.find((x) => x.id === etape.encaissementId)
    if (!e) return
    // La caisse : une contre-passation sans mouvement qui la rendrait négative, ou une caisse pas lue, ont grisé le bouton.
    if (retenuParLaCaisse(caisseDeLaContrePassation(lu, e, etape))) return
    const cp = contrePassationDe(e, lu.parts)
    // Nul : l'encaissement n'a jamais été déclaré, et sa contre-passation ne se déclarera pas.
    const hote = declarationActive(lu.declarations, e.id)?.hote ?? null
    // Le débit cité (étape VF5b) : nommé dans la confirmation, et le cinquième paramètre de la fonction — absent sans débit,
    // pour que l'appel d'hier reste celui d'hier.
    const debit = etape.ligneBancaireId == null ? undefined : lu.mouvements.find((m) => m.id === etape.ligneBancaireId)
    if (!window.confirm(dire(
      `Contre-passer l’encaissement du ${formatDate(e.date_encaissement)} de ${formatMoney(e.montant)} sur ${nature} ?\n\n`
      + `Sera écrite au registre une contre-passation datée du ${formatDate(etape.date)} : ${formatMoney(cp.montantCentimes / 100)}, `
      + `dont ${partsEnMots(cp.parts)}, du même moyen de paiement (${libelleMoyen(e.moyen)}), motif « ${etape.motif} ».\n\n`
      + (debit
        ? `Elle cite le débit qui défait l’encaissement : ${libelleMouvement(debit)}, ${formatMoney(debit.montant)}.\n\n`
        : '')
      + (hote == null
        ? 'L’encaissement n’a jamais été déclaré : ni lui ni sa contre-passation ne se déclarent. Puis le bon encaissement '
          + 's’enregistre, s’il y a lieu : l’annulation libère le reste de la facture.'
        : `Elle se déclare ensuite à son tour sur ${hote} ; puis le bon encaissement s’enregistre : l’annulation libère le `
          + 'reste de la facture et le mouvement.'),
    ))) return
    verrou.current = true
    setEnCours('contre-passer')
    setErreur(null)
    setMessage(null)
    try {
      const { error } = await supabase.rpc('annuler_encaissement', {
        p_dossier_id: dossierId, p_encaissement_id: e.id, p_date: etape.date, p_motif: etape.motif,
        ...(etape.ligneBancaireId == null ? {} : { p_ligne_bancaire_id: etape.ligneBancaireId }),
      })
      if (error) setErreur(refusDUnGesteDesVentes(error, 'La contre-passation n’a pas pu être enregistrée.'))
      else {
        setMessage(`Contre-passation enregistrée : ${formatMoney(cp.montantCentimes / 100)} le ${formatDate(etape.date)}. `
          + (hote == null
            ? 'Elle ne se déclare pas : l’encaissement qu’elle annule ne l’a jamais été.'
            : `Elle se déclare à son tour sur ${hote}.`))
        setEtape(null)
      }
      await lire(!error)
      onUpdated()
    } catch (err) {
      setErreur(refusDUnGesteDesVentes(err, 'La contre-passation n’a pas pu être enregistrée.'))
    } finally {
      setEnCours(null)
      verrou.current = false
    }
  }

  // LE RELEVÉ DES STATUTS, AU MOMENT DE DÉCLARER (étape d7) : sur un clic, sous le verrou de la fenêtre — une déclaration
  // inscrite pendant qu'il court se jugerait sur des statuts qu'on n'a pas encore relus. La fenêtre relit sa facture, ses
  // statuts et la connexion avant de relâcher, et l'onglet relit les siens.
  async function releverStatuts() {
    if (verrou.current) return
    verrou.current = true
    setEnCours('relever')
    setErreur(null)
    setMessage(null)
    setResultatReleve(null)
    try {
      const r = await releverEtNommer(dossierId, false)
      if (r.erreur !== null) setErreur(r.erreur)
      else setResultatReleve(r.resultat)
      await Promise.all([lire(false), lireConnexion()])
      onUpdated()
    } catch (err) {
      setErreur(refusDUnGesteDesVentes(err, 'Les statuts de la plateforme n’ont pas pu être lus.'))
    } finally {
      setEnCours(null)
      verrou.current = false
    }
  }

  return (
    <div style={overlayStyle}>
      <div ref={fenetre} className="card" role="dialog" aria-modal="true" aria-labelledby="fenetre-vente-encaissements" style={{ width: 'min(820px, 95vw)', maxHeight: '92vh', overflowY: 'auto' }}>
        <h2 id="fenetre-vente-encaissements" style={{ marginTop: 0 }}>Encaissements de la facture {facture.numero}</h2>
        <p className="muted" style={{ marginTop: -8 }}>
          {facture.tiers_nom}, du {formatDate(facture.date_emission)}, {formatMoney(facture.montant_ttc)}{espace === 'client'
            ? ' TTC. Un encaissement s’enregistre ici, au registre de ton activité ; rien ne part vers une plateforme ni vers l’administration.'
            : ' TTC. Un encaissement s’enregistre ici, au registre du dossier ; rien ne part vers une plateforme ni vers l’administration.'}
        </p>

        {manques.length > 0 ? (
          <>
            {manques.map((m) => (
              // Le motif technique (« 500 lignes lues sur 900 », le message de la base) au cabinet seul ; au client, en infobulle (PRAT4-Q1,
              // comme la liste des règlements).
              <BandeauLecturePartielle
                key={m.quoi} quoi={m.quoi} motif={m.motif} accord={m.accord} consequence={dire(m.consequence)} technique={espace === 'cabinet'}
              />
            ))}
          </>
        ) : !lu ? (
          <p className="muted">Chargement…</p>
        ) : !contexte ? (
          <p className="error-text">
            {espace === 'client'
              ? 'Cette facture n’a pas été retrouvée parmi celles de ton activité : rien n’est proposé. Ferme cette fenêtre et relis tes factures.'
              : 'Cette facture n’a pas été retrouvée dans le dossier : rien n’est proposé. Rouvrez l’onglet Factures.'}
          </p>
        ) : (
          <Contenu
            dossierId={dossierId} contexte={contexte} lu={lu} statutTva={statutTva} aujourdHui={aujourdHui}
            formulaire={formulaire} setFormulaire={setFormulaire} etape={etape} setEtape={setEtape} enCours={enCours}
            onEnregistrer={enregistrer} onRetirer={retirer} onDeclarer={declarer} onContrePasser={contrePasser}
            connexion={connexion} connexionErreur={connexionErreur} onRelever={releverStatuts}
            espace={espace} gereLaBanque={gereLaBanque} acces={acces} mouvementImpose={mouvementImpose}
            contrePassationImposee={contrePassationImposee}
          />
        )}

        {resultatReleve && <BilanReleveStatuts resultat={resultatReleve} espace={espace} />}
        {message && <p className="muted" role="status">{dire(message)}</p>}
        {erreur && <p className="error-text">{pourLEspaceSiTexte(espace, erreur)}</p>}

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={enCours != null}>Fermer</button>
        </div>
      </div>
    </div>
  )
}

function Contenu({
  dossierId, contexte, lu, statutTva, aujourdHui, formulaire, setFormulaire, etape, setEtape, enCours, onEnregistrer,
  onRetirer, onDeclarer, onContrePasser, connexion, connexionErreur, onRelever, espace, gereLaBanque, acces, mouvementImpose,
  contrePassationImposee,
}: {
  dossierId: string
  contexte: ContexteFacture
  lu: Lu
  statutTva: StatutTva | null
  aujourdHui: string
  formulaire: Formulaire | null
  setFormulaire: (f: Formulaire) => void
  etape: Etape | null
  setEtape: (e: Etape | null) => void
  enCours: string | null
  onEnregistrer: () => void
  onRetirer: (e: EncaissementEcran) => void
  onDeclarer: () => void
  onContrePasser: () => void
  connexion: ConnexionPlateformeVue | null | undefined
  connexionErreur: string | null
  onRelever: () => void
  espace: EspaceVentes
  // Le droit « Banque » de qui saisit : sans lui, aucun mouvement ne se propose ni ne se désigne (module d2, refus 2).
  gereLaBanque: boolean
  // Qui est le client (étape P4c) : « par le client » de ce qu'il a enregistré, contre-passé ou déclaré, sur des accès lus en entier.
  acces: AccesDuDossier
  // Le mouvement que la fiche d'un crédit impose (étape VF5c), ou nul : le choix parmi les propositions.
  mouvementImpose: string | null
  // La contre-passation que la fiche d'un débit impose (étape VF5d), ou nulle.
  contrePassationImposee: ContrePassationImposee | null
}) {
  const dire = (texte: string) => montantsAuFormatDeLApplication(pourLEspace(espace, texte))
  const facture = lu.factures.find((f) => f.id === contexte.facture.id) as FactureEmise
  const statuts = statutsDeLaFacture(lu.statuts, facture.id)
  const obligation = obligationEncaissee(facture, lu.lignes, statutTva)
  // Ce qu'une facture source demande de plus (étape VF5b) ; pour toute autre facture, les jugements rendent ceux d'hier.
  const vente = venteDe(lu)
  const source = facture.source_de_la_vente
  const reste = resteDe(contexte, lu)
  const colonneTtc = source ? 'TTC net des avoirs' : 'TTC de la facture'
  const surLaFacture = refusDeLaFacture(contexte)
  const siens = lu.encaissements.filter((e) => e.facture_id === facture.id)
  const partsDe = (id: string) => lu.parts.filter((p) => p.encaissement_id === id)
  const mouvement = (id: string | null) => (id == null ? undefined : lu.mouvements.find((m) => m.id === id))
  const impose = mouvement(mouvementImpose)
  const declares = encaissementsDeclares(lu.declarations)
  const offerte = DECLARATION_OFFERTE.includes(obligation.etat)
  const hoteAcceptee = plateformeAcceptee(facture.id, lu.transmissions, lu.evenements)

  // L'étape ouverte se montre : elle naît sous la liste, que la fenêtre fait souvent défiler hors de vue.
  const refEtape = useRef<HTMLDivElement>(null)
  const cleEtape = etape ? `${etape.type}-${etape.encaissementId}` : null
  useEffect(() => {
    if (cleEtape) refEtape.current?.scrollIntoView?.({ block: 'nearest' })
  }, [cleEtape])

  // L'effet des avoirs. Pour une facture qui n'est pas source, À L'ÉCRAN SEULEMENT : la base ne les déduit pas, et le
  // plafond d'un encaissement reste le total de la facture (entrée d2) ; le client, lui, ne doit plus ce qu'un avoir a
  // crédité. Pour une facture source, la base plafonne net des avoirs validés (EC3-Q10) : le reste ci-dessus l'est déjà.
  const avoirs = lu.factures.filter((f) => f.type === 'avoir' && f.statut === 'validee' && f.facture_origine_id === facture.id)
  const crediteCentimes = avoirs.reduce((s, a) => s + Math.round(-a.montant_ttc * 100), 0)
  const attenduCentimes = Math.max(reste.resteCentimes - crediteCentimes, 0)

  // Les paiements des pièces, ceux qu'un virement mixte fait à son exemplaire compris (étape VF5h). Aucun par la caisse
  // (étape C9a) : les propositions ne nomment que des MOUVEMENTS du relevé (`propositionsEncaissement` n'en lit pas
  // d'autre), et la fenêtre sert aussi le client, à qui la caisse n'est pas ouverte.
  const exemplaires = exemplairesDe(lu)
  const propositions = propositionsEncaissement(
    contexte, lu.pieces,
    paiementsDesPieces(lu.mouvements, lu.reglements, partsEncaissees(contexte.dossierId, lu.encaissements, vente, exemplaires),
      AUCUN_PAIEMENT_PAR_LA_CAISSE),
    lu.mouvements, aujourdHui, gereLaBanque, vente, obligation.etat,
  )
  const saisie = formulaire ? saisieDe(formulaire) : null
  const refus = saisie ? refusEnregistrementVente(contexte, saisie, lu.mouvements, aujourdHui, gereLaBanque, vente) : null
  // Le geste qu'accepte la base mais qui laisserait le mouvement cité inclassable (étape VF5b) : dit, jamais refusé. Depuis
  // l'étape VF5h, l'encaissement d'une facture qui n'est pas source sur un mouvement que ceux d'une facture source
  // réservent aussi : son classement le compte, et exige son exemplaire.
  const inclassable = saisie && refus == null
    ? inclassableApresEnregistrement(contexte, saisie, lu.mouvements, vente, exemplaires)
    : null
  const choisie = formulaire?.ligneBancaireId ? propositions.find((p) => p.ligneBancaireId === formulaire.ligneBancaireId) ?? null : null
  const moyen = formulaire ? MOYENS_ENCAISSEMENT.find((m) => m.moyen === formulaire.moyen) ?? null : null
  // LA CAISSE, ÉTAPE C6 : des espèces ne citent aucun crédit — la garde des encaissements le refuse
  // (`especes_sans_mouvement`). Sur le crédit qu'impose la fiche d'un mouvement, le moyen ne s'offre pas ; ailleurs, choisi,
  // aucun mouvement ne se propose ni ne se désigne, et celui qui l'était tombe dans la même saisie (un champ devenu sans
  // objet). Le refus du module, sur la saisie telle qu'elle part, reste la seconde ceinture.
  const offerts = moyensOfferts(mouvementImpose !== null)
  const sansCredit = formulaire ? moyenSansCredit(formulaire.moyen) : false
  // L'échéance de la saisie, sous la règle des encaissements enregistrés (diff-28#1) : seulement quand la déclaration est en
  // jeu — offerte, ou l'obligation à préciser ; sans objet ou refusée, rien ne se déclare, et rien ne s'annonce.
  const echeanceSaisie = formulaire && formulaire.date !== '' && (offerte || obligation.etat === 'a_preciser')
    ? echeanceDeDeclaration(formulaire.date, statutTva)
    : null
  const nomPiece = (id: string) => {
    const p = lu.pieces.find((x) => x.id === id)
    return p ? (p.tiers ?? p.nom_fichier) : 'une pièce'
  }
  // LA JUMELLE OU UNE AUTRE PIÈCE (ligne 28.6, lib/ventesJumelles.ts) : un mouvement qui paie la pièce jumelle de cette
  // facture paie la même vente — c'est attendu ; un mouvement qui paie une autre pièce, que rien ne relie à la facture,
  // paie peut-être le PDF de la même vente, qui la compterait deux fois. Le pont le dit ; les refus n'en dépendent pas.
  const idsJumelles = new Set(piecesJumelles(contexte, lu.pieces).map((p) => p.id))
  const payeesJumelles = choisie ? choisie.piecesPayees.filter((id) => idsJumelles.has(id)) : []
  const payeesAutres = choisie ? choisie.piecesPayees.filter((id) => !idsJumelles.has(id)) : []

  // Où et comment le statut se déclare, ou pourquoi rien ne se déclare d'ici.
  const commentSeDeclare = !offerte
    ? obligation.etat === 'sans_objet'
      ? 'Aucun encaissement de cette facture ne se déclare.'
      : obligation.etat === 'a_preciser'
        ? statutTva == null
          ? (espace === 'client'
            ? 'Rien ne se déclare d’ici : ton cabinet doit d’abord préciser ton statut de TVA.'
            : 'Rien ne se déclare d’ici : précisez d’abord le statut de TVA du dossier.')
          : 'Rien ne se déclare d’ici tant que l’obligation est à préciser.'
        : 'Rien ne se déclare d’ici pour une facture mixte : seule la part des services se déclarerait, et ses lignes ne disent pas laquelle.'
    : surLaFacture?.cle === 'rejetee'
      ? messageDeclaration('facture_rejetee')
      : hoteAcceptee == null
        ? messageDeclaration('sans_transmission_acceptee')
        : espace === 'client'
          ? `Il se déclare hors de l’application, sur ${hoteAcceptee} — la plateforme qui a accepté la facture : tu y saisis `
            + 'le statut « Encaissée » (ou ton cabinet le fait), puis tu l’inscris ici par « Déclaré sur la plateforme ». Rien ne '
            + 'part d’ici vers la plateforme ni vers l’administration.'
          : `Il se déclare hors de l’application, sur ${hoteAcceptee} — la plateforme qui a accepté la facture : le cabinet ou le `
            + 'client y saisit le statut « Encaissée », puis l’inscrit ici par « Déclaré sur la plateforme ». Rien ne part d’ici '
            + 'vers la plateforme ni vers l’administration.'

  function changerMontant(texte: string) {
    if (!formulaire) return
    setFormulaire({ ...formulaire, montant: texte, parts: partsProposees(centimesDuTexte(texte), reste.parTaux) })
  }

  function choisirMouvement(id: string) {
    if (!formulaire) return
    const p = propositions.find((x) => x.ligneBancaireId === id)
    if (!p) {
      setFormulaire({ ...formulaire, ligneBancaireId: null })
      return
    }
    // La proposition remplit la date, le montant et la répartition ; le moyen reste à choisir.
    setFormulaire({
      ...formulaire,
      ligneBancaireId: p.ligneBancaireId,
      date: p.date,
      montant: montantPourSaisie(p.montantCentimes),
      parts: reste.parTaux.map((t) => {
        const part = p.repartition.find((x) => x.taux === t.taux)
        return { taux: t.taux, montant: part ? montantPourSaisie(part.centimes) : '' }
      }),
    })
  }

  // Ce que la colonne « Déclaration » dit d'un encaissement : déclaré (où, quand, la note) ; à déclarer, où et avant
  // quand ; ou pourquoi il ne se déclare pas d'ici. Et, d'une contre-passation, l'encaissement qu'elle annule et son motif.
  function celluleDeclaration(e: EncaissementEcran): ReactNode {
    if (e.retire_le != null) return '—'
    const annule = e.annule_id == null ? undefined : lu.encaissements.find((x) => x.id === e.annule_id)
    const lignes: ReactNode[] = []
    if (e.annule_id != null) {
      lignes.push(
        <div key="annule">
          Annule l’encaissement {annule ? `du ${formatDate(annule.date_encaissement)} de ${formatMoney(annule.montant)}` : ''} —
          motif : « {e.motif ?? ''} »
        </div>,
      )
    }
    const d = declarationActive(lu.declarations, e.id)
    if (d) {
      lignes.push(
        <div key="declare">
          Déclaré {dire(MANIERE[d.canal])} sur {d.hote} le {formatDate(d.cree_le)}{d.etat === 'envoi' ? ' — issue inconnue' : ''}
          {estLeClient(acces, d.cree_par) && (
            <> <span className="badge badge-neutral badge-une-ligne" title={TITRES_PAR_LE_CLIENT.declaration}>{PAR_LE_CLIENT}</span></>
          )}
        </div>,
      )
      if (d.note) lignes.push(<div key="note" className="note-declaration">Note : {d.note}</div>)
      return <div>{lignes}</div>
    }
    const refusDecl = offerte
      ? refusDeclaration(dossierId, e.id, lu.encaissements, lu.declarations, lu.transmissions, lu.evenements, lu.statuts, null)
      : null
    // Une paire qui ne se déclare pas (étape VF5d2) : ni « à déclarer », ni échéance, de l'encaissement comme de sa
    // contre-passation. L'encaissement dont la base inscrirait encore la déclaration garde « Déclaré sur la plateforme »,
    // pour qui l'y aurait déclaré sans l'inscrire ici : la phrase dit à quoi il sert.
    if (paireNonDeclaree(e, lu.encaissements, declares)) {
      lignes.push(<div key="paire">{dire(PAIRE_NON_DECLAREE)}</div>)
      if (e.annule_id == null && refusDecl == null && offerte) lignes.push(<div key="ailleurs">{dire(PAIRE_DECLAREE_AILLEURS)}</div>)
      return <div>{lignes}</div>
    }
    if (!offerte) lignes.push(<div key="hors">Ne se déclare pas d’ici : voir le statut « Encaissée » ci-dessus.</div>)
    else if (refusDecl == null) {
      lignes.push(<div key="ou">À déclarer sur {plateformeDeLaDeclaration(e, lu.declarations, lu.transmissions, lu.evenements)}</div>)
    } else lignes.push(<div key="refus">{dire(refusDecl.message)}</div>)
    // L'échéance, tant que le statut est (ou peut être) dû : une facture rejetée n'en a plus, une obligation sans objet ou
    // refusée non plus.
    const echeance = (offerte && (refusDecl == null || refusDecl.cle === 'sans_transmission_acceptee'))
      || obligation.etat === 'a_preciser'
      ? echeanceDeDeclaration(e.date_encaissement, statutTva)
      : null
    // Un retard ne se dit que d'une obligation DUE : facultative, rien n'est en retard.
    const enRetard = echeance != null && obligation.etat === 'due' && echeance.date < aujourdHui
    if (echeance) {
      lignes.push(
        <div key="echeance">
          {echeance.libelle}
          {enRetard && <> <span className="badge badge-danger">Échéance dépassée</span></>}
        </div>,
      )
    }
    return <div>{lignes}</div>
  }

  const enEtape = etape ? lu.encaissements.find((x) => x.id === etape.encaissementId && x.facture_id === facture.id) : undefined

  return (
    <>
      <div className="field">
        <label>Le statut « Encaissée »</label>
        <p style={{ margin: 0 }}>{dire(obligation.raison)}</p>
        <p className="muted" style={{ margin: '4px 0 0' }}>{dire(commentSeDeclare)}</p>
      </div>

      {statuts.length > 0 && (
        <div className="field">
          <label>{dire('Statuts lus sur la plateforme du client')}</label>
          <ul className="statuts-lus">
            {statuts.map((s) => <StatutDeLaFacture key={s.id} statut={s} />)}
          </ul>
        </div>
      )}

      <div className="field">
        <label>Reste à encaisser : {formatMoney(reste.resteCentimes / 100)}</label>
        <div className="table-scroll tableau-adaptable">
          <table className="table-empilable-etroite">
            <thead><tr><th>Taux de TVA</th><th>{colonneTtc}</th><th>Encaissé</th><th>Reste</th></tr></thead>
            <tbody>
              {reste.parTaux.map((t) => (
                <tr key={t.taux}>
                  <td data-libelle="Taux de TVA">{tauxAffiche(t.taux)}</td>
                  <td data-libelle={colonneTtc}>{formatMoney(t.ttcCentimes / 100)}</td>
                  <td data-libelle="Encaissé">{formatMoney(t.encaisseCentimes / 100)}</td>
                  <td data-libelle="Reste">{formatMoney(t.resteCentimes / 100)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td><strong>Total</strong></td>
                <td data-libelle={colonneTtc}>{formatMoney(reste.ttcCentimes / 100)}</td>
                <td data-libelle="Encaissé">{formatMoney(reste.encaisseCentimes / 100)}</td>
                <td data-libelle="Reste">{formatMoney(reste.resteCentimes / 100)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        {avoirs.length > 0 && source && (
          <p className="muted" style={{ margin: '6px 0 0' }}>
            {avoirs.length === 1 ? 'L’avoir' : 'Les avoirs'} {avoirs.map((a) => a.numero ?? '—').join(', ')} de cette facture
            {avoirs.length === 1 ? ' en crédite ' : ' en créditent '}{formatMoney(crediteCentimes / 100)} : la facture est
            source de sa vente, et la base plafonne ses encaissements au total net de ses avoirs validés — le reste ci-dessus
            en est net.
          </p>
        )}
        {avoirs.length > 0 && !source && (
          <p className="muted" style={{ margin: '6px 0 0' }}>
            {avoirs.length === 1 ? 'L’avoir' : 'Les avoirs'} {avoirs.map((a) => a.numero ?? '—').join(', ')} de cette facture
            {avoirs.length === 1 ? ' en crédite ' : ' en créditent '}{formatMoney(crediteCentimes / 100)} : le client ne doit plus
            que {formatMoney(attenduCentimes / 100)} sur ce reste. C’est un affichage seulement — la base ne déduit pas les
            avoirs, et un encaissement reste plafonné au total de la facture.
          </p>
        )}
      </div>

      <div className="field">
        <label>Encaissements enregistrés</label>
        {siens.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>Aucun encaissement enregistré pour cette facture.</p>
        ) : (
          <div className="table-scroll tableau-adaptable">
            <table className="table-empilable">
              <thead>
                <tr><th>Date</th><th>Moyen</th><th>Montant</th><th>Mouvement</th><th>Répartition</th><th>État</th><th>Déclaration</th><th></th></tr>
              </thead>
              <tbody>
                {siens.map((e) => {
                  const refusDuRetrait = refusRetraitVente(dossierId, e.id, lu.encaissements, declares, lu.mouvements, vente)
                  const phraseDuMouvementNonLu = mouvementJugeParLaBase(e.id, lu.encaissements, lu.mouvements, vente)
                  // Ce que la caisse dit du retrait que la fonction accepterait (la relecture du 31/10/2026) : les espèces
                  // déjà servies, sous les mots de la base, ou la caisse pas lue — le bouton grisé ; au client, que la
                  // base en jugera. Hors des espèces d'une facture source, rien.
                  const caisseRetrait = refusDuRetrait == null ? caisseDuRetrait(lu, e) : PERMIS_PAR_LA_CAISSE
                  // « Déclaré sur la plateforme » : un encaissement ou une contre-passation qui compte, pas encore déclaré,
                  // que la base inscrirait, sous une obligation due ou facultative.
                  const declarable = offerte && e.retire_le == null && !declares.has(e.id)
                    && refusDeclaration(dossierId, e.id, lu.encaissements, lu.declarations, lu.transmissions, lu.evenements, lu.statuts, null) == null
                  // « Contre-passer » : un encaissement déclaré, à la place de « Retirer » ; depuis l'étape VF5d2, aussi
                  // l'encaissement jamais déclaré d'une facture source, à côté de « Retirer », quand un débit libre du
                  // relevé peut se citer — sa contre-passation l'exige. Tout ce qui précède la date se juge sans elle (et,
                  // pour ce dernier, avec le débit qui reste à choisir) : un premier refus « date à renseigner » dit que
                  // rien d'autre ne s'y oppose.
                  const avecDebit = debitObligatoire(dossierId, e.id, lu.encaissements, lu.declarations, vente)
                  const refusCp = refusDuRetrait?.cle === 'declare' || avecDebit
                    ? refusContrePassationAvantLaDate(
                      dossierId, e.id, lu.encaissements, lu.declarations, aujourdHui, lu.mouvements, gereLaBanque, vente,
                    )
                    : null
                  // Le rang 21 (étape VF5h2) : l'encaissement déclaré d'une facture qui n'est pas source, que compte un
                  // virement mixte classé, ne se contre-passe ni sans débit ni avec (le rang 15) — aucune date, aucun motif
                  // n'y changent rien : « Contre-passer » ne s'offre pas, et ce motif se dit à la place de celui du retrait,
                  // qui renvoie à la contre-passation.
                  const sansIssue = refusDuRetrait?.cle === 'declare'
                    ? refusContrePassationSansIssue(dossierId, e.id, lu.encaissements, lu.mouvements, vente)
                    : null
                  const contrePassable = sansIssue == null && refusCp?.cle === 'date_absente'
                    && (!avecDebit || debitsCitables(dossierId, e, lu.mouvements).length > 0)
                  const contrePasse = lu.encaissements.some((a) => a.annule_id === e.id && a.retire_le == null)
                  return (
                    <tr key={e.id}>
                      <td data-libelle="Date">{formatDate(e.date_encaissement)}</td>
                      <td data-libelle="Moyen">{libelleMoyen(e.moyen)}</td>
                      <td data-libelle="Montant">{formatMoney(e.montant)}</td>
                      <td data-libelle="Mouvement" style={{ overflowWrap: 'anywhere' }}>
                        {/* Sans « Banque », le relevé n'est pas lu : un mouvement désigné se dit, sans « — » qui le nierait. */}
                        {!gereLaBanque && e.ligne_bancaire_id != null
                          ? 'Un mouvement du relevé, que ton accès ne montre pas'
                          : libelleMouvement(mouvement(e.ligne_bancaire_id))}
                        {/* Le chèque remis le 30 décembre d'un exercice validé (étape VF7a) : au cabinet, il se rattache encore. */}
                        {espace === 'cabinet' && rattachableApresLaFrontiere(e, vente) && (
                          <div className="muted">{RATTACHEMENT_APRES_LA_FRONTIERE}</div>
                        )}
                      </td>
                      <td data-libelle="Répartition">
                        <span>{partsDe(e.id).map((p) => `${tauxAffiche(p.taux)} : ${formatMoney(p.montant)}`).join(' · ') || '—'}</span>
                      </td>
                      <td data-libelle="État">
                        {e.retire_le != null
                          ? <span className="badge badge-neutral">Retiré le {formatDate(e.retire_le)}</span>
                          : e.annule_id != null
                            ? <span className="badge badge-warning">Annulation</span>
                            : contrePasse
                              ? <span className="badge badge-neutral">{dire('Contre-passé')}</span>
                              : <span className="badge badge-ok">Enregistré</span>}
                        {estLeClient(acces, e.cree_par) && (
                          <> <span
                            className="badge badge-neutral badge-une-ligne"
                            title={e.annule_id != null ? TITRES_PAR_LE_CLIENT.contrePassation : TITRES_PAR_LE_CLIENT.encaissement}
                          >{PAR_LE_CLIENT}</span></>
                        )}
                      </td>
                      <td data-libelle="Déclaration" className="muted cellule-declaration">{celluleDeclaration(e)}</td>
                      <td className="td-actions">
                        {refusDuRetrait == null && (
                          <button
                            type="button" className="btn btn-outline btn-sm" disabled={enCours != null || retenuParLaCaisse(caisseRetrait)}
                            onClick={() => onRetirer(e)}
                          >
                            {enCours === `retirer-${e.id}` ? 'Retrait…' : 'Retirer'}
                          </button>
                        )}
                        {caisseRetrait.etat !== 'permis' && (
                          <span className="muted" style={{ fontSize: '0.82rem' }}>{dire(caisseRetrait.message)}</span>
                        )}
                        {refusDuRetrait == null && !gereLaBanque && phraseDuMouvementNonLu !== null && (
                          <span className="muted" style={{ fontSize: '0.82rem' }}>{phraseDuMouvementNonLu}</span>
                        )}
                        {declarable && (
                          <button
                            type="button" className="btn btn-outline btn-sm" disabled={enCours != null}
                            onClick={() => setEtape({ type: 'declarer', encaissementId: e.id, note: '' })}
                          >
                            Déclaré sur la plateforme
                          </button>
                        )}
                        {contrePassable && (
                          <button
                            type="button" className="btn btn-outline btn-sm" disabled={enCours != null}
                            onClick={() => setEtape(contrePassationImposee?.encaissementId === e.id
                              ? etapeImposee(lu, e.id, contrePassationImposee.ligneBancaireId)
                              : { type: 'contre-passer', encaissementId: e.id, date: '', motif: '', ligneBancaireId: null })}
                          >
                            {dire('Contre-passer')}
                          </button>
                        )}
                        {refusDuRetrait != null && refusDuRetrait.cle !== 'deja_retire' && (
                          <span className="muted" style={{ fontSize: '0.82rem' }}>{dire((sansIssue ?? refusDuRetrait).message)}</span>
                        )}
                        {/* Jamais déclaré, l'encaissement se retire : ce qui retient sa contre-passation — pas de
                            « Banque », pas de débit libre, une contre-passation déjà vivante — ne se dit pas à côté. */}
                        {refusCp != null && !contrePassable && !avecDebit && sansIssue == null && (
                          <span className="muted" style={{ fontSize: '0.82rem' }}>{dire(refusCp.message)}</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {etape?.type === 'declarer' && enEtape && (
        <div ref={refEtape}>
          <EtapeDeclaration
            dossierId={dossierId} lu={lu} facture={facture} encaissement={enEtape} etape={etape} setEtape={setEtape}
            enCours={enCours} onDeclarer={onDeclarer} connexion={connexion} connexionErreur={connexionErreur}
            onRelever={onRelever} espace={espace}
          />
        </div>
      )}
      {etape?.type === 'contre-passer' && enEtape && (
        <div ref={refEtape}>
          <EtapeContrePassation
            dossierId={dossierId} lu={lu} encaissement={enEtape} etape={etape} setEtape={setEtape} aujourdHui={aujourdHui}
            enCours={enCours} onContrePasser={onContrePasser} espace={espace} gereLaBanque={gereLaBanque}
            debitImpose={contrePassationImposee?.encaissementId === enEtape.id ? contrePassationImposee.ligneBancaireId : null}
          />
        </div>
      )}

      {surLaFacture ? (
        <p className="alerte-tva">{dire(surLaFacture.message)}</p>
      ) : reste.resteCentimes <= 0 ? (
        <p className="muted">La facture est entièrement encaissée : il n’y a plus rien à enregistrer.</p>
      ) : formulaire && saisie && (
        <div className="field">
          <label>Enregistrer un encaissement</label>

          {mouvementImpose !== null ? (
            <div className="field">
              <label>Mouvement du relevé</label>
              <p style={{ margin: 0 }}>
                {impose ? `${libelleMouvement(impose)} · ${formatMoney(impose.montant)}` : 'Mouvement introuvable parmi ceux du relevé lus ici.'}
              </p>
              <p className="muted" style={{ margin: '4px 0 0' }}>
                Imposé par la fiche du mouvement, dans l’onglet Banque : l’encaissement s’enregistre sur ce crédit. La date et
                le montant en sont proposés ; le moyen reste à choisir — hors les espèces, qui ne citent aucun crédit :
                leur encaissement s’enregistre sans mouvement, depuis l’onglet Factures.
              </p>
            </div>
          ) : !gereLaBanque ? (
            <p className="muted" style={{ margin: '0 0 8px' }}>
              Ton accès ne porte pas « Banque » sur cette société : le relevé n’est pas lu ici, et aucun mouvement ne s’y
              propose ni ne s’y désigne. L’encaissement s’enregistre sans mouvement.
            </p>
          ) : sansCredit ? (
            <p className="muted" style={{ margin: '0 0 8px' }}>
              {espace === 'client'
                ? 'Des espèces ne citent aucun mouvement du relevé : l’encaissement s’enregistre sans mouvement, le jour où tu '
                  + 'les reçois. Leur dépôt en banque, ton cabinet le classe à part.'
                : 'Des espèces ne citent aucun mouvement du relevé : l’encaissement s’enregistre sans mouvement, le jour où elles '
                  + 'sont reçues. Leur dépôt en banque se classe à part, depuis la fiche du crédit dans l’onglet Banque.'}
            </p>
          ) : (
          <div className="field">
            <label htmlFor="encaissement-mouvement">Mouvement du relevé (facultatif)</label>
            <select
              id="encaissement-mouvement" value={formulaire.ligneBancaireId ?? ''}
              onChange={(ev) => choisirMouvement(ev.target.value)}
            >
              <option value="">Aucun mouvement</option>
              {propositions.map((p) => (
                <option key={p.ligneBancaireId} value={p.ligneBancaireId}>
                  {libelleMouvement(mouvement(p.ligneBancaireId))} · {formatMoney(p.creditCentimes / 100)}
                  {p.ecartCentimes !== 0 ? ` (écart ${formatMoney(p.ecartCentimes / 100)})` : ''}
                </option>
              ))}
            </select>
            {propositions.length === 0 ? (
              <p className="muted" style={{ margin: '4px 0 0' }}>
                Aucun mouvement ne se propose : ni paiement de la pièce jumelle, ni crédit du relevé qui fasse le reste à
                l’écart des frais près. Un encaissement sans mouvement s’enregistre aussi (espèces, chèque pas encore crédité).
              </p>
            ) : choisie ? (
              <p className="muted" style={{ margin: '4px 0 0' }}>
                {choisie.source === 'jumelle' ? 'Paiement de la pièce jumelle — la même vente, reçue comme pièce. ' : 'Crédit du relevé. '}
                {choisie.explication}
                {choisie.clientCite ? ' Le libellé du mouvement cite le client.' : ''}
                {payeesJumelles.length > 0
                  ? ` Ce mouvement paie la pièce jumelle de cette facture (${payeesJumelles.map(nomPiece).join(', ')}) : `
                    + 'c’est la même vente.'
                  : ''}
                {payeesAutres.length > 0
                  ? ` Ce mouvement paie ${payeesJumelles.length > 0 ? 'aussi' : 'déjà'} `
                    + `${payeesAutres.length > 1 ? 'd’autres pièces' : 'une autre pièce'}, que rien ne relie à cette facture `
                    + `(${payeesAutres.map(nomPiece).join(', ')}) : si c’est le PDF de cette vente, elle compte deux fois — `
                    + (espace === 'client' ? 'ne garde qu’une pièce par facture.' : 'ne gardez qu’une pièce par facture.')
                  : ''}
              </p>
            ) : (
              <p className="muted" style={{ margin: '4px 0 0' }}>
                {propositions.length === 1 ? 'Un mouvement se propose' : `${propositions.length} mouvements se proposent`} :
                le choisir remplit la date, le montant et la répartition.
              </p>
            )}
          </div>
          )}

          <div className="field-row">
            <div className="field">
              <label htmlFor="encaissement-date">Date de l’encaissement</label>
              <input
                id="encaissement-date" type="date" value={formulaire.date}
                onChange={(ev) => setFormulaire({ ...formulaire, date: ev.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="encaissement-montant">Montant encaissé (€)</label>
              <ChampNombre
                id="encaissement-montant" regles={REGLES_D_UN_MONTANT_ENCAISSE} value={formulaire.montant}
                onChange={(ev) => changerMontant(ev.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="encaissement-moyen">Moyen de paiement</label>
              <select
                id="encaissement-moyen" value={formulaire.moyen}
                onChange={(ev) => setFormulaire({
                  ...formulaire,
                  moyen: ev.target.value,
                  // Des espèces ne citent aucun mouvement : celui que la saisie désignait tombe avec ce choix. Un crédit
                  // imposé n'offre pas les espèces, et ne tombe jamais.
                  ligneBancaireId: mouvementImpose === null && moyenSansCredit(ev.target.value) ? null : formulaire.ligneBancaireId,
                })}
              >
                <option value="">Choisir…</option>
                {offerts.map((m) => <option key={m.moyen} value={m.moyen}>{m.libelle}</option>)}
              </select>
            </div>
          </div>
          {moyen?.dateARetenir && <p className="muted" style={{ margin: '-6px 0 8px' }}>Date à retenir : {moyen.dateARetenir}</p>}
          {formulaire.date !== '' && formulaire.date < facture.date_emission && (
            <p className="muted" style={{ margin: '-6px 0 8px' }}>
              {phraseDuPaiementAvantLaFacture(obligation.etat)}
            </p>
          )}
          {echeanceSaisie && <p className="muted" style={{ margin: '-6px 0 8px' }}>{echeanceSaisie.libelle}</p>}
          {frontiereJugeeParLaBase(facture, vente) && <p className="note-info">{FRONTIERE_JUGEE_PAR_LA_BASE}</p>}

          <div className="table-scroll tableau-adaptable">
            <table className="table-empilable table-formulaire">
              <thead><tr><th>Taux de TVA</th><th>Reste à ce taux</th><th>Part encaissée (€)</th></tr></thead>
              <tbody>
                {formulaire.parts.map((p, i) => {
                  const t = reste.parTaux.find((x) => x.taux === p.taux)
                  return (
                    <tr key={p.taux}>
                      <td data-libelle="Taux de TVA">{tauxAffiche(p.taux)}</td>
                      <td data-libelle="Reste à ce taux">{t ? formatMoney(t.resteCentimes / 100) : '—'}</td>
                      <td data-libelle="Part encaissée (€)">
                        <ChampNombre
                          aria-label={`Part à ${tauxAffiche(p.taux)}`} regles={REGLES_D_UN_MONTANT_ENCAISSE} value={p.montant}
                          onChange={(ev) => setFormulaire({
                            ...formulaire,
                            parts: formulaire.parts.map((q, j) => (j === i ? { ...q, montant: ev.target.value } : q)),
                          })}
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="muted" style={{ margin: '4px 0 8px' }}>
            Proposée au prorata de ce qui reste à chaque taux ; corrigible. Une part laissée vide n’est pas envoyée.
          </p>

          {refus && <p className="alerte-tva" style={{ marginTop: 0 }}>{dire(refus.message)}</p>}
          {inclassable && <p className="note-info">{dire(inclassable)}</p>}

          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary" disabled={refus != null || enCours != null} onClick={onEnregistrer}>
              {enCours === 'enregistrer' ? 'Enregistrement…' : 'Enregistrer l’encaissement'}
            </button>
          </div>
        </div>
      )}
    </>
  )
}

// UN STATUT LU SUR LA PLATEFORME DU CLIENT : son libellé de la DGFiP, sa date — civile, ou l'horodatage tel qu'écrit, son
// fuseau n'étant pas dit —, qui l'a posé, ses motifs, son commentaire et ses montants tels qu'écrits ; un refus ou un
// rejet porte sa conséquence. Un 211 n'est jamais un encaissement : c'est l'acheteur qui dit avoir payé.
function StatutDeLaFacture({ statut: s }: { statut: StatutLu }) {
  const annulation = estUneAnnulation(s.code)
  const auteur = auteurDuStatut(s.createur_role)
  const quand = s.date_statut ? `du ${formatDate(s.date_statut)}` : s.emis_le ? `horodaté le ${horodatageTelQuEcrit(s.emis_le)}` : null
  const montants = montantsTelsQuEcrits(s.montants)
  return (
    <li className={annulation ? 'releve-annulation' : undefined}>
      <span className={`badge ${classeStatutLu(s.code)}`}>{libelleStatutLu(s.code)}</span>
      {quand && <> {quand}</>}
      {auteur && <>, posé par {auteur}</>}
      {annulation && <> — {CONSEQUENCE_ANNULATION}.</>}
      {s.code === '211' && <> — l’acheteur dit avoir payé ; ce n’est pas un encaissement, qui s’enregistre ici.</>}
      {s.motifs && <div>Motifs : {s.motifs}</div>}
      {s.commentaire && <div>Commentaire : {s.commentaire}</div>}
      {montants && <div>Montants, tels qu’écrits : {montants}</div>}
      <div className="releve-avertissement">Lu sur {s.hote} le {formatDate(s.lu_le)}</div>
    </li>
  )
}

// « DÉCLARÉ SUR LA PLATEFORME » : ce qu'il faut saisir sur la plateforme, champ par champ (le numéro de la facture, la
// date de paiement, le montant encaissé TTC en euros et sa répartition par taux — fiche officielle du statut ; pour une
// contre-passation, des montants négatifs et le motif d'annulation en commentaire, règles P1.15 et P1.17 de l'annexe 7
// des spécifications externes), une note facultative, et les refus de la base avant le clic.
function EtapeDeclaration({
  dossierId, lu, facture, encaissement: e, etape, setEtape, enCours, onDeclarer, connexion, connexionErreur, onRelever, espace,
}: {
  dossierId: string
  lu: Lu
  facture: FactureEmise
  encaissement: EncaissementEcran
  etape: Extract<Etape, { type: 'declarer' }>
  setEtape: (e: Etape | null) => void
  enCours: string | null
  onDeclarer: () => void
  connexion: ConnexionPlateformeVue | null | undefined
  connexionErreur: string | null
  onRelever: () => void
  espace: EspaceVentes
}) {
  const dire = (texte: string) => montantsAuFormatDeLApplication(pourLEspace(espace, texte))
  const contrePassation = e.annule_id != null
  const hote = plateformeDeLaDeclaration(e, lu.declarations, lu.transmissions, lu.evenements)
  const refus = refusDeclaration(dossierId, e.id, lu.encaissements, lu.declarations, lu.transmissions, lu.evenements, lu.statuts, noteEnvoyee(etape.note))
  // Un refus de l'ACHETEUR fait sur la plateforme du client ne se connaît qu'une fois ses statuts relevés (étape d7) :
  // la fenêtre dit ce qu'elle en SAIT — lus jusqu'au bout et quand, ou pas encore — et offre de les relever. Celui que
  // Super PDP rend, la base et le module le connaissent. Une contre-passation suit l'encaissement qu'elle annule, la
  // facture eût-elle été refusée depuis.
  const surPlateformeDuClient = !contrePassation && hote != null && lu.transmissions.some((t) =>
    t.facture_id === facture.id && t.hote === hote && t.canal === 'plateforme' && t.etat === 'accepte')
  const verification = surPlateformeDuClient && hote != null
    ? verificationAvantDeclaration(hote, statutsDeLaFacture(lu.statuts, facture.id), connexion, connexionErreur, formatDate)
    : null
  const champs: { champ: string; valeur: string }[] = [
    { champ: 'Plateforme', valeur: hote ?? '—' },
    { champ: 'Numéro de la facture', valeur: facture.numero ?? '—' },
    { champ: contrePassation ? 'Date du décaissement' : 'Date de paiement', valeur: formatDate(e.date_encaissement) },
    {
      champ: contrePassation ? 'Montant décaissé TTC, en euros (négatif)' : 'Montant encaissé TTC, en euros',
      valeur: formatMoney(e.montant),
    },
    ...partsDeLEncaissement(lu.parts, e.id).map((p) => ({ champ: `Dont, au taux de ${tauxAffiche(p.taux)}`, valeur: formatMoney(p.centimes / 100) })),
    ...(contrePassation ? [{ champ: 'Commentaire : le motif d’annulation', valeur: e.motif ?? '—' }] : []),
  ]
  return (
    <div className="field etape-encaissement">
      <h3>
        Déclaré sur la plateforme — {dire(contrePassation ? 'la contre-passation' : 'l’encaissement')} du {formatDate(e.date_encaissement)}
      </h3>
      <p>
        {espace === 'client'
          ? 'Saisis d’abord sur la plateforme le statut « Encaissée » de la facture, avec ces données ; puis inscris ici que c’est fait. Rien ne part d’ici.'
          : 'Saisissez d’abord sur la plateforme le statut « Encaissée » de la facture, avec ces données ; puis inscrivez ici que c’est fait. Rien ne part d’ici.'}
        {contrePassation && dire(' Une contre-passation est un décaissement : ses montants se saisissent en négatif, et son motif '
          + 'd’annulation en commentaire du statut.')}
      </p>
      {/* Un refus lu n'a rien à vérifier : la déclaration est refusée, et le refus de la base le dit sous le tableau. */}
      {verification && verification.etat !== 'refusee' && (
        <div className="verification-declaration">
          <p>{dire(verification.texte)}</p>
          {verification.relevable && (
            <button type="button" className="btn btn-outline btn-sm" disabled={enCours != null} onClick={onRelever}>
              {enCours === 'relever' ? 'Lecture des statuts…' : 'Lire les statuts de la plateforme'}
            </button>
          )}
        </div>
      )}
      <div className="table-scroll tableau-adaptable">
        <table className="table-empilable-etroite">
          <thead><tr><th>Champ de la plateforme</th><th>À saisir</th></tr></thead>
          <tbody>
            {champs.map((c) => (
              <tr key={c.champ}>
                <td><strong>{c.champ}</strong></td>
                <td data-libelle="À saisir" style={{ overflowWrap: 'anywhere' }}>{c.valeur}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="field">
        {/* La note est lue par le client qui porte la case « Ventes » (migration ventes_du_client) — et par le cabinet, quand
            c'est le client qui l'écrit : le libellé le dit. */}
        <label htmlFor="declaration-note">{espace === 'client' ? LIBELLE_NOTE_DECLARATION_CLIENT : LIBELLE_NOTE_DECLARATION}</label>
        <textarea
          id="declaration-note" rows={3} value={etape.note}
          onChange={(ev) => setEtape({ ...etape, note: ev.target.value })}
        />
        <p className="muted" style={{ margin: '4px 0 0' }}>2 000 caractères au plus. Elle ne se modifie plus ensuite.</p>
      </div>
      {refus && <p className="alerte-tva" style={{ marginTop: 0 }}>{dire(refus.message)}</p>}
      <div className="rangee-boutons">
        <button type="button" className="btn btn-outline" disabled={enCours != null} onClick={() => setEtape(null)}>Annuler</button>
        <button type="button" className="btn btn-primary" disabled={refus != null || enCours != null} onClick={onDeclarer}>
          {enCours === 'declarer' ? 'Inscription…' : 'Inscrire la déclaration'}
        </button>
      </div>
    </div>
  )
}

// « CONTRE-PASSER » UN ENCAISSEMENT DÉCLARÉ : la date du décaissement, jamais proposée — l'écran ne la choisit pas à la
// place du cabinet —, le motif d'annulation, ce qui sera écrit, et les refus de la base avant le clic, au jour de
// Paris. Pour une facture SOURCE (étape VF5b), le débit qui défait l'encaissement, choisi parmi les débits libres du
// dossier — avec « Banque » seulement : sans lui le relevé n'est pas lu, et rien ne s'y choisit —, et ce qu'il
// deviendrait. Le débit IMPOSÉ par la fiche d'un débit (étape VF5d) ne se choisit pas : il se dit, et sa date est
// proposée — le jour où la banque a défait l'encaissement, que le cabinet corrige s'il le faut. L'encaissement JAMAIS
// DÉCLARÉ d'une facture source (étape VF5d2) ne se contre-passe qu'en citant ce débit : il devient obligatoire, l'étape
// le dit, et ni lui ni sa contre-passation ne se déclarent.
function EtapeContrePassation({
  dossierId, lu, encaissement: e, etape, setEtape, aujourdHui, enCours, onContrePasser, espace, gereLaBanque, debitImpose,
}: {
  dossierId: string
  lu: Lu
  encaissement: EncaissementEcran
  etape: Extract<Etape, { type: 'contre-passer' }>
  setEtape: (e: Etape | null) => void
  aujourdHui: string
  enCours: string | null
  onContrePasser: () => void
  espace: EspaceVentes
  gereLaBanque: boolean
  // Le débit que la fiche d'un débit impose à CETTE contre-passation (étape VF5d), ou nul.
  debitImpose: string | null
}) {
  const dire = (texte: string) => montantsAuFormatDeLApplication(pourLEspace(espace, texte))
  const hote = declarationActive(lu.declarations, e.id)?.hote ?? '—'
  const impose = debitImpose === null ? undefined : lu.mouvements.find((m) => m.id === debitImpose)
  const cp = contrePassationDe(e, lu.parts)
  const vente = venteDe(lu)
  const source = lu.factures.find((f) => f.id === e.facture_id)?.source_de_la_vente === true
  const debits = source && gereLaBanque ? debitsCitables(dossierId, e, lu.mouvements) : []
  // Jamais déclaré, d'une facture source : sa contre-passation n'existe qu'avec le débit qui l'a défait (étape VF5d2).
  const sansDeclaration = debitObligatoire(dossierId, e.id, lu.encaissements, lu.declarations, vente)
  // Le droit « Banque » de qui saisit : sans lui, un débit retenu — la case retirée pendant que la fenêtre est ouverte —
  // se refuse avant le clic, sous les mots de la base (migration contre_passation_banque).
  const refus = refusContrePassationVente(
    dossierId, e.id, lu.encaissements, lu.declarations, etape.date === '' ? null : etape.date, etape.motif, aujourdHui,
    etape.ligneBancaireId, lu.mouvements, gereLaBanque, vente,
  )
  const inclassable = refus == null
    ? inclassableApresContrePassation(dossierId, e.id, lu.encaissements, etape.ligneBancaireId, lu.mouvements, vente, exemplairesDe(lu))
    : null
  // La caisse (la relecture du 31/10/2026) : sans débit cité, la contre-passation d'espèces d'une facture source en fait sortir
  // ces espèces au jour du décaissement. La garde de la caisse, différée, ne refusait qu'après le clic : ses mots avant, le
  // bouton grisé ; une caisse pas lue, retenue ; au client, que la base en jugera. Après les refus de la fonction, qui
  // passent d'abord.
  const caisse = refus == null ? caisseDeLaContrePassation(lu, e, etape) : PERMIS_PAR_LA_CAISSE
  return (
    <div className="field etape-encaissement">
      <h3>{dire('Contre-passer l’encaissement du')} {formatDate(e.date_encaissement)} — {formatMoney(e.montant)}</h3>
      {sansDeclaration ? (
        <p>
          {dire('Cet encaissement n’a jamais été déclaré : il se retire — ou, quand la banque l’a défait (le chèque revenu impayé, '
            + 'la somme rendue), il se contre-passe en citant ce débit. Retirer efface le fait ; contre-passer le garde : l’argent '
            + 'est venu, puis reparti. Ni lui ni sa contre-passation ne se déclarent.')}
        </p>
      ) : (
        <p>
          {dire('Un encaissement déclaré ne se retire pas : il s’annule par une contre-passation de montant opposé, qui se déclare à '
            + 'son tour sur')} {hote} ; puis le bon encaissement s’enregistre.
        </p>
      )}
      <div className="field">
        <label htmlFor="contre-passation-date">Date du décaissement</label>
        <input
          id="contre-passation-date" type="date" value={etape.date}
          onChange={(ev) => setEtape({ ...etape, date: ev.target.value })}
        />
        <p className="muted" style={{ margin: '4px 0 0' }}>
          Le jour où l’encaissement est défait — le chèque revenu impayé, la somme rendue — ou, pour une déclaration faite
          par erreur, le jour où elle est corrigée ; ni avant l’encaissement ({formatDate(e.date_encaissement)}), ni dans
          l’avenir.
        </p>
      </div>
      <div className="field">
        {/* Le motif est lu par le client qui porte la case « Ventes » (migration ventes_du_client) — et par le cabinet, quand
            c'est le client qui l'écrit : le libellé le dit. */}
        <label htmlFor="contre-passation-motif">
          {espace === 'client' ? LIBELLE_MOTIF_CONTRE_PASSATION_CLIENT : LIBELLE_MOTIF_CONTRE_PASSATION}
        </label>
        <textarea
          id="contre-passation-motif" rows={3} value={etape.motif}
          onChange={(ev) => setEtape({ ...etape, motif: ev.target.value })}
        />
        <p className="muted" style={{ margin: '4px 0 0' }}>Obligatoire, 2 000 caractères au plus.</p>
      </div>
      {debitImpose !== null ? (
        <div className="field">
          <label>Débit qui défait l’encaissement</label>
          <p style={{ margin: 0 }}>
            {impose ? `${libelleMouvement(impose)} · ${formatMoney(impose.montant)}` : 'Mouvement introuvable parmi ceux du relevé lus ici.'}
          </p>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            {dire('Imposé par la fiche du débit, dans l’onglet Banque : la contre-passation cite ce débit. Sa date en est proposée, '
              + 'et se corrige ; le motif reste à saisir.')}
          </p>
        </div>
      ) : source && gereLaBanque && (
        <div className="field">
          <label htmlFor="contre-passation-debit">
            Débit qui défait l’encaissement ({sansDeclaration ? 'obligatoire' : 'facultatif'})
          </label>
          <select
            id="contre-passation-debit" value={etape.ligneBancaireId ?? ''}
            onChange={(ev) => setEtape({ ...etape, ligneBancaireId: ev.target.value === '' ? null : ev.target.value })}
          >
            <option value="">{sansDeclaration ? 'Choisir le débit…' : 'Aucun débit'}</option>
            {debits.map((m) => (
              <option key={m.id} value={m.id}>{libelleMouvement(m)} · {formatMoney(m.montant)}</option>
            ))}
          </select>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            {debits.length === 0
              ? (sansDeclaration
                ? dire('Aucun débit libre au relevé : jamais déclaré, cet encaissement ne se contre-passe qu’en citant le débit qui '
                  + 'l’a défait ; sans lui, il se retire.')
                : dire('Aucun débit libre au relevé : la contre-passation s’enregistre sans mouvement.'))
              : 'Le chèque revenu impayé, la somme rendue : le débit du relevé qui défait l’encaissement'
                + (sansDeclaration ? ' — obligatoire ici, l’encaissement n’ayant jamais été déclaré. ' : '. ')
                + dire('Seul un débit que rien ne classe encore se cite ; il se classe ensuite par cette contre-passation.')}
          </p>
        </div>
      )}
      <p className="muted">
        Sera écrit : {formatMoney(cp.montantCentimes / 100)}, dont {partsEnMots(cp.parts)}, du même moyen de paiement
        ({libelleMoyen(e.moyen)}).
      </p>
      {refus && <p className="alerte-tva" style={{ marginTop: 0 }}>{dire(refus.message)}</p>}
      {inclassable && <p className="note-info">{pourLEspace(espace, inclassable)}</p>}
      {caisse.etat !== 'permis' && (
        <p className={caisse.etat === 'juge_par_la_base' ? 'note-info' : 'alerte-tva'} style={{ marginTop: 0 }}>
          {pourLEspace(espace, caisse.message)}
        </p>
      )}
      <div className="rangee-boutons">
        <button type="button" className="btn btn-outline" disabled={enCours != null} onClick={() => setEtape(null)}>Annuler</button>
        <button
          type="button" className="btn btn-primary" disabled={refus != null || retenuParLaCaisse(caisse) || enCours != null}
          onClick={onContrePasser}
        >
          {dire(enCours === 'contre-passer' ? 'Contre-passation…' : 'Enregistrer la contre-passation')}
        </button>
      </div>
    </div>
  )
}

const overlayStyle: CSSProperties = {
  position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50, padding: 20,
}
