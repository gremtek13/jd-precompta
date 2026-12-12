import { libelleCompteTenu, libelleDuPlanComptable } from './comptes'
import { comptesDeTiers, compteDeTiers, lignesEngagementPourPiece, type ModeleComptable } from './engagement'
import { lignesEngagementAvecEcarts } from './ecartsDeReglement'
import { ECARTS_DE_REGLEMENT_PREVUS } from './rolesDuChange'
import type { PlanComptable } from './planComptable'
import { comptesDeBanqueDuDossier, planDuMouvement, refusDesBanquesDesPaiements, type BanquesDuDossier } from './banqueDuMouvement'
import { compteTvaDe, montantRetenu, tvaVentilee } from './montantRetenu'
import {
  centimesParDateSelon, estParLeReleve, rattachementsTresorerie, type PaiementDePiece, type PaiementParLaCaisse, type PaiementParLeReleve,
  type PaiementsDesPieces,
} from './rattachement'
import type { AcquisitionDuBien } from './amortissements'
import { ecritureParReglement, reglementsDeLaDate, repartirLesLignesPartagees, seRepartit } from './ecritureParReglement'
import { estFigee } from './validationExercice'
import { dateLocaleDe } from './format'
import { exemplaireDUneSource, type FacturesSources } from './facturesSources'
import { libelleDUnePiece, type PieceLibellee } from './libellesDesVentes'
import { PARTS_PERSONNELLES_ABSENTES, partageDansLesMoteurs, type PartsPersonnelles } from './partsPersonnellesDesMoteurs'
import { refusDeLaNoteRembourseeAvecSaPart } from './noteDeFraisEnTresorerie'
import type { ANouveau, Categorie, CompteNotesDeFrais, EcritureBrouillon, Piece } from './types'
import { accorder, accorderLeGroupe } from './pluriel'

// Suggestions de compte PCG / poste 2035 par catégorie de dépense — un point de départ à
// valider ou ajuster par le cabinet (voir "Comptes manquants" dans Écritures, "Postes manquants"
// dans Clôture), jamais enregistré tout seul : ça ne fait que pré-remplir le champ avant le clic
// explicite sur "Enregistrer". Indexé sur le "code" stable de la catégorie (pas le libellé,
// modifiable) — ne joue donc que pour les catégories globales par défaut (dossier_id null) ; une
// catégorie propre à un dossier reste à renseigner à la main, faute de correspondance connue.
export const SUGGESTIONS_COMPTE_PAR_CODE: Record<string, { compte: string; poste2035: string }> = {
  achats_fournisseurs: { compte: '606100', poste2035: 'Achats' },
  loyer: { compte: '613200', poste2035: 'Loyers et charges locatives' },
  assurance: { compte: '616100', poste2035: "Primes d'assurance" },
  carburant_deplacements: { compte: '625100', poste2035: 'Frais de déplacement' },
  notes_frais: { compte: '625700', poste2035: 'Frais de réception, de représentation' },
  honoraires: { compte: '622600', poste2035: 'Honoraires ne constituant pas des rétrocessions' },
  frais_bancaires: { compte: '627000', poste2035: 'Frais financiers' },
  ventes_prestations: { compte: '706000', poste2035: 'Recettes' },
}

// Une ligne d'écriture brouillon avant insertion (pas encore d'id) — le shape exact attendu par
// `ecritures_brouillon`, hors ligne_bancaire_id (uniquement pertinent pour la contrepartie banque).
export interface LigneAGenerer {
  dossier_id: string
  piece_id: string
  date: string
  libelle: string
  sens: 'debit' | 'credit'
  statut: 'proposee'
  compte: string
  montant: number
  // Le mouvement bancaire d'une ligne de BANQUE — la contrepartie d'un paiement en trésorerie, les deux
  // lignes d'un règlement en engagement (voir lib/engagement.ts) ; absent des lignes d'une facture et de
  // la charge. C'est lui qui range un règlement au journal de banque dans le FEC, et qui retire la ligne
  // quand le rapprochement est annulé.
  ligne_bancaire_id?: string
  // L'opération de caisse d'une ligne de CAISSE — la contrepartie d'un paiement de la pièce par la caisse (étape C9a), au
  // compte de la caisse du plan, que la garde du brouillon juge (`garder_ecriture_de_caisse`, migration
  // `paiement_par_la_caisse`) ; absente de toute autre ligne. Elle range la ligne au journal de sa pièce, et la retire
  // avec les écritures de sa pièce.
  operation_caisse_id?: string
}

// OÙ UNE PIÈCE S'ÉCRIT : le compte de sa catégorie, ou — pour la facture d'un bien IMMOBILISÉ — le compte
// d'immobilisation de sa nature (lib/amortissements.ts, `acquisitionsDesBiens`). C'est l'écriture d'ACQUISITION
// (ligne 26.6, étape b) : sans elle, le FEC amortissait un bien qu'il n'avait jamais vu entrer, et le
// paiement de sa facture manquait à la banque. L'immobilisation décide aussi du compte de TVA (445620 au
// lieu de 445660) et, en engagement, du compte de tiers (404000 au lieu de 401000).
export interface CibleComptable {
  compte: string
  immobilisation: boolean
  /**
   * En trésorerie, la pièce ne s'écrit qu'à ses paiements, jamais pour la part que rien ne paie (étape A8c4) : la pièce
   * citée par une facture reprise, dont le registre de la facture règle le reste. Posé par `marquerLesPiecesCitees`
   * (lib/facturesSources.ts) seulement ; absent, la pièce s'écrit comme hier. Sans effet en engagement.
   */
  paiementsSeuls?: true
}

// Ligne(s) charge/produit (+ TVA séparée le cas échéant) pour une pièce donnée — extrait de
// EcrituresTab pour être appelé aussi bien en génération initiale (une pièce sans encore d'écriture)
// qu'en régénération (une pièce déjà passée en écritures, mais modifiée depuis — voir
// piecesDesynchronisees dans EcrituresTab). Ne couvre jamais la contrepartie banque, gérée séparément
// par synchroniserContrepartieBanque (voir lib/contrepartieBanque.ts).
//
// La TVA ne se ventile que pour un dossier ASSUJETTI. Un dossier exonéré ne la récupère pas : sa
// charge est le TTC, sur une seule ligne, et rien ne passe en 445660 — une TVA déductible qu'il ne
// déduira jamais serait un actif qui n'existe pas, et une charge amputée d'autant dans le FEC et la
// balance (voir lib/montantRetenu.ts). Sans valeur par défaut : un appelant qui l'oublie doit le
// découvrir à la compilation.
//
// L'ÉCRITURE EST DATÉE COMME LA 2035 COMPTE LA PIÈCE : au PAIEMENT quand le rapprochement le connaît,
// à la date de facture sinon (lib/rattachement.ts). Elle portait la date de facture en toutes
// circonstances, pendant que sa contrepartie banque portait celle du paiement : une facture de
// décembre réglée en janvier avait sa charge dans le FEC et la balance d'un exercice et sa 2035 dans
// l'autre — et une écriture à cheval sur deux FEC, déséquilibrée dans chacun. `paiements` : les
// mouvements rapprochés de CETTE pièce ; sans valeur par défaut, une liste vide datant tout à la
// facture.
//
// Une pièce réglée en partie reçoit une ligne par date — la part payée au paiement, le reste à la
// facture —, ses montants répartis au centime près, le dernier morceau prenant l'arrondi pour que la
// somme reste celle de la pièce. Une part que rien ne date (ni paiement, ni date de pièce) prend la
// date du DÉPÔT, le repli d'avant.
//
// ET, LES QUATRE CHAMPS D'UN BNC EXPORTÉS, UNE LIGNE DE CHARGE ET UNE DE TVA PAR RÈGLEMENT D'UNE MÊME DATE (lot FEC22c2 ;
// lib/ecritureParReglement.ts) : une pièce payée le même jour par deux modes — la banque et la caisse, la banque et la poche
// de l'exploitant, la banque et la part que rien ne paie encore — fait deux écritures du FEC, et la validation fige le mode
// sur chaque LIGNE ; la charge de la date se répartit donc entre ses règlements, comme le fichier la répartissait
// (`repartirLesLignesPartagees`, la même fonction des deux côtés), et chaque ligne n'appartient qu'à une écriture. Le total
// de la date, de la pièce et de chaque compte est intact : la 2035, la balance et le contrôle des écritures (qui compare des
// soldes par date et par compte) n'y voient rien. Le drapeau baissé (`CHAMPS_BNC_EXPORTES`), une ligne par date, comme hier.
export function lignesChargeProduitPourPiece(
  dossierId: string, piece: Piece, cible: CibleComptable, assujettiTva: boolean,
  paiements: readonly PaiementDePiece[],
  // Le plan du dossier (lib/planComptable.ts) : le compte de TVA de la pièce est celui de son rôle.
  plan: PlanComptable,
  // LA PART PERSONNELLE DES PIÈCES (conception 64, § 8, point 3 ; lib/partsPersonnellesDesMoteurs.ts) : absentes (le drapeau
  // baissé), l'écriture d'hier à l'octet ; lues, une pièce qui en porte une s'écrit partagée — voir plus bas.
  parts: PartsPersonnelles,
): LigneAGenerer[]
/**
 * La forme d'hier, sans les parts : celle d'un test d'un autre lot (`declaration2035.test.ts`), qu'on ne touche pas. L'application
 * n'appelle que la première (`partsPersonnellesAppelants.test.ts`), et la génération passe par `lignesChargeProduitPartagees`.
 */
export function lignesChargeProduitPourPiece(
  dossierId: string, piece: Piece, cible: CibleComptable, assujettiTva: boolean, paiements: readonly PaiementDePiece[], plan: PlanComptable,
): LigneAGenerer[]
export function lignesChargeProduitPourPiece(
  dossierId: string, piece: Piece, cible: CibleComptable, assujettiTva: boolean, paiements: readonly PaiementDePiece[], plan: PlanComptable,
  parts?: PartsPersonnelles,
): LigneAGenerer[] {
  return lignesChargeProduitPartagees(dossierId, piece, cible, assujettiTva, paiements, plan, parts ?? PARTS_PERSONNELLES_ABSENTES)
}

function lignesChargeProduitPartagees(
  dossierId: string, piece: Piece, cible: CibleComptable, assujettiTva: boolean,
  paiements: readonly PaiementDePiece[], plan: PlanComptable, parts: PartsPersonnelles,
): LigneAGenerer[] {
  const sensPiece: 'debit' | 'credit' = piece.type_piece === 'vente' ? 'credit' : 'debit'
  // Une pièce de vente, « Recette » et sa date ; un achat, son fournisseur (FEC22-Q7, lib/libellesDesVentes.ts).
  const libelle = libelleDUnePiece(piece)

  // Un montant de pièce négatif (avoir, remboursement — ça arrive, une pièce validée existante en a
  // un) inverse le sens réel de l'écriture : une "charge" négative est en réalité un crédit, jamais un
  // débit avec un montant négatif. `montant` reste toujours une grandeur positive, sinon le contrôle
  // débit = crédit (voir analyserEcritures) se fausse silencieusement — un solde qui semble équilibré
  // à zéro montant près pourrait en réalité être doublé dans le mauvais sens.
  function ligne(date: string, compte: string, montant: number): LigneAGenerer {
    const sens = montant >= 0 ? sensPiece : (sensPiece === 'debit' ? 'credit' : 'debit')
    return { dossier_id: dossierId, piece_id: piece.id, date, libelle, statut: 'proposee', compte, sens, montant: Math.abs(montant) }
  }

  // La répartition au centime est celle que la 2035 compte (`centimesParDate`, lib/rattachement.ts) : un seul
  // calcul, pour que la déclaration et le FEC disent le même centime d'une pièce payée sur deux exercices.
  //
  // ET LA TVA D'UNE DATE COMPLÈTE SA CHARGE : la charge et la TVA se répartissent ENSEMBLE, comme la pièce, puis la
  // charge s'ôte. Arrondies chacune de son côté, deux parts au demi-centime ajoutaient un centime à une date et
  // l'ôtaient à l'autre — 40 € TTC payés en deux fois, 16,67 + 3,34 face à 20,00 de banque —, et l'écriture d'une
  // pièce payée sur deux exercices ne tombait plus juste face à la banque de chacun : la validation, qui la veut
  // équilibrée au centime, la refusait sans qu'aucun geste ne puisse la réparer. La TVA de la pièce reste entière.
  //
  // LA PART PERSONNELLE D'UNE PIÈCE (conception 64, § 6 et § 8, point 3) : un PRÉLÈVEMENT de l'exploitant, jamais une charge.
  // Partagée une fois sur la pièce entière (`partageDansLesMoteurs`, les montants mêmes de cette écriture), la pièce s'écrit
  // en trois parts : la charge déductible seule au compte de sa catégorie, la TVA de la part professionnelle seule au compte de
  // TVA (hypothèse H5), et la part personnelle, TVA comprise, au compte de l'exploitant DU PLAN (le rôle `exploitant`, jamais
  // un compte écrit ici). Chaque part se répartit par date comme la pièce, la suivante complétant la précédente : la charge
  // d'une date est celle que la 2035 compte à cette date (`centimesParDateSelon` sur la charge déductible, le calcul même de
  // declaration2035.ts), et charge, TVA et part personnelle d'une date font le total de la date d'hier — la banque de chaque
  // paiement reste en face, l'écriture équilibrée au centime. Une part qui ne se partage pas : rien (l'appelant a retenu la
  // pièce, `refusDeLaPartPersonnelle`). Sans part, ou les parts absentes : les deux parts d'hier, au bit près.
  const partage = partageDansLesMoteurs(piece, parts, assujettiTva)
  if (partage.etat === 'refusee') return []
  const partagee = partage.etat === 'partagee'
  const tva = partagee ? partage.tvaDeductibleCentimes / 100 : tvaVentilee(piece, assujettiTva)
  const charge = partagee ? partage.chargeCentimes / 100 : tva ? montantRetenu(piece, assujettiTva)! : piece.montant_ttc!
  const personnelle = partagee ? partage.personnelleCentimes / 100 : 0
  const paiementsSeuls = cible.paiementsSeuls === true
  const charges = centimesParDateSelon(piece, charge, paiements, paiementsSeuls)
  const tvas = tva
    ? centimesParDateSelon(piece, charge + tva, paiements, paiementsSeuls).map((t, i) => ({ date: t.date, centimes: t.centimes - charges[i].centimes }))
    : []
  const personnelles = personnelle
    ? centimesParDateSelon(piece, charge + tva + personnelle, paiements, paiementsSeuls)
      .map((t, i) => ({ date: t.date, centimes: t.centimes - charges[i].centimes - (tva ? tvas[i].centimes : 0) }))
    : []

  const compteTva = compteTvaDe(piece, cible.immobilisation, plan)
  const parReglement = ecritureParReglement()
  return charges.flatMap((f, i) => {
    const centimesTva = tva ? tvas[i].centimes : 0
    const centimesPersonnels = personnelle ? personnelles[i].centimes : 0
    const reglements = parReglement ? reglementsDeLaDate(piece, paiements, f.date) : []
    if (seRepartit(reglements)) {
      // En centimes SIGNÉS, le débit positif, comme le fichier les répartit : un arrondi au demi-centime tombe du même côté.
      // La part personnelle avant la TVA, qui reste la dernière et complète le total de chaque règlement.
      const signe = sensPiece === 'debit' ? 1 : -1
      const partagees = repartirLesLignesPartagees([
        signe * f.centimes, ...(personnelle ? [signe * centimesPersonnels] : []), ...(tva ? [signe * centimesTva] : []),
      ], reglements.map((r) => r.part))
      const charge = partagees[0]
      const perso = personnelle ? partagees[1] : null
      const taxe = tva ? partagees[partagees.length - 1] : null
      return reglements.flatMap((_, k) => [
        ...(charge[k] !== 0 ? [ligne(f.date, cible.compte, (signe * charge[k]) / 100)] : []),
        ...(perso && perso[k] !== 0 ? [ligne(f.date, plan.exploitant, (signe * perso[k]) / 100)] : []),
        ...(taxe && taxe[k] !== 0 ? [ligne(f.date, compteTva, (signe * taxe[k]) / 100)] : []),
      ])
    }
    // Une part nulle ne fait pas de ligne, la charge comme sa TVA : la base refuse un montant nul, et l'insertion d'un
    // seul tenant de la génération emporterait tout le lot avec elle.
    const lignes = f.centimes !== 0 ? [ligne(f.date, cible.compte, f.centimes / 100)] : []
    // Rien à ventiler : la charge est ce qui a été payé, face au mouvement bancaire. Une part de TVA
    // arrondie à zéro sur un paiement partiel ne fait pas de ligne vide.
    if (tva && centimesTva !== 0) lignes.push(ligne(f.date, compteTva, centimesTva / 100))
    if (centimesPersonnels !== 0) lignes.push(ligne(f.date, plan.exploitant, centimesPersonnels / 100))
    return lignes
  })
}

// LA PIÈCE QUE SA PART PERSONNELLE RETIENT (conception 64, § 8, point 3) : rien ne s'écrit d'elle, et le refus se dit — comme la
// pièce dont une banque ne se sait pas (`refusDesBanquesDesPaiements`). Une part qui ne se partage pas (son hors taxe et sa TVA
// ne font pas son TTC, ou son TTC manque) : la 2035 ne la compte pas non plus (`partsNonPartagees`). EN ENGAGEMENT, une pièce
// partagée : l'écriture de la facture, son compte de tiers et ses règlements ne savent pas encore porter la part (la question
// PARTNDE3-Q1) — l'écrire entière déduirait la TVA de la part personnelle que la CA3 ne déduit pas. Null : rien ne la retient.
export function refusDeLaPartPersonnelle(
  piece: Pick<Piece, 'id' | 'montant_ht' | 'montant_tva' | 'montant_ttc'>, parts: PartsPersonnelles, assujettiTva: boolean,
  modele: Pick<ModeleComptable, 'mode'>,
): string | null {
  const partage = partageDansLesMoteurs(piece, parts, assujettiTva)
  if (partage.etat === 'refusee') return `Sa part personnelle ne se partage pas : ${partage.refus}`
  if (partage.etat === 'partagee' && modele.mode === 'engagement') {
    return 'Sa part personnelle ne s’écrit pas encore dans une comptabilité d’engagement : la pièce attend que l’écriture de sa facture sache la porter.'
  }
  return null
}

// La contrepartie BANQUE d'un paiement, en trésorerie : la banque au montant de CE paiement — le mouvement
// entier d'un rapprochement, la part d'un règlement groupé —, à sa date, et dans le sens de son SIGNE,
// jamais du type de la pièce. Un compte banque est un compte d'actif : une entrée l'augmente au débit, une
// sortie le diminue au crédit, quel que soit le type de la pièce en face — c'est ce qui écrit juste un
// remboursement, ou l'avoir déduit d'un virement groupé. Un paiement de zéro euro n'en écrit aucune.
//
// Écrite ici, et non plus seulement au rapprochement (contrepartieBanque.ts) : une pièce payée en
// plusieurs fois — un acompte puis un virement groupé — n'en recevait qu'UNE, celle du premier paiement,
// et son écriture restait déséquilibrée sans que rien ne sache la compléter.
export function ligneContrepartieBanque(
  dossierId: string, piece: Pick<Piece, 'id'> & PieceLibellee,
  paiement: Pick<PaiementParLeReleve, 'id' | 'date' | 'montant'>,
  plan: PlanComptable,
): LigneAGenerer | null {
  if (!paiement.montant) return null
  return {
    dossier_id: dossierId, piece_id: piece.id, ligne_bancaire_id: paiement.id, date: paiement.date,
    libelle: libelleDUnePiece(piece), statut: 'proposee', compte: plan.banque,
    montant: Math.abs(paiement.montant), sens: paiement.montant > 0 ? 'debit' : 'credit',
  }
}

// La contrepartie CAISSE d'un paiement de la pièce par la caisse (étape C9a ; CAISSE-Q4, (B)), en trésorerie : le compte de
// la caisse DU PLAN, à la date de l'opération, de son montant, dans le sens de ses espèces — au débit quand elles entrent
// (une vente encaissée en espèces), au crédit quand elles sortent (un achat payé) —, l'opération ET la pièce citées. C'est
// la seule ligne que la garde du brouillon admet pour un paiement (`garder_ecriture_de_caisse`, migration
// `paiement_par_la_caisse` : son paiement, son compte, son sens, pas au-delà de son montant), celle que
// `contrepartieDuPaiement` (lib/paiementParLaCaisse.ts) redit — `paiementParLaCaisse.test.ts` les confronte. Écrite par la
// génération et par « Régénérer », comme la banque : la pièce peut n'être ni validée ni écrite au jour du paiement, et un
// seul chemin vers la contrepartie d'une pièce ne diverge pas. Un paiement de zéro euro n'en écrit aucune.
export function ligneContrepartieCaisse(
  dossierId: string, piece: Pick<Piece, 'id'> & PieceLibellee,
  paiement: Pick<PaiementParLaCaisse, 'operation_caisse_id' | 'date' | 'montant'>,
  plan: PlanComptable,
): LigneAGenerer | null {
  if (!paiement.montant) return null
  return {
    dossier_id: dossierId, piece_id: piece.id, operation_caisse_id: paiement.operation_caisse_id, date: paiement.date,
    libelle: libelleDUnePiece(piece), statut: 'proposee', compte: plan.caisse,
    montant: Math.abs(paiement.montant), sens: paiement.montant > 0 ? 'debit' : 'credit',
  }
}

// La contrepartie d'un paiement, de l'un ou l'autre moyen : la banque d'un paiement par le relevé, la caisse d'un paiement
// par la caisse.
export function ligneContrepartieDuPaiement(
  dossierId: string, piece: Pick<Piece, 'id'> & PieceLibellee, paiement: PaiementDePiece, plan: PlanComptable,
): LigneAGenerer | null {
  return estParLeReleve(paiement)
    ? ligneContrepartieBanque(dossierId, piece, paiement, plan)
    : ligneContrepartieCaisse(dossierId, piece, paiement, plan)
}

// La ligne est-elle la contrepartie d'un paiement par la caisse ? Celle d'une PIÈCE qui cite une opération de caisse : la
// seule que la base admette (`ecritures_brouillon_caisse_sans_autre_source`), une opération saisie n'en portant jamais.
export function estContrepartieCaisse(e: Pick<EcritureBrouillon, 'piece_id' | 'operation_caisse_id'>): boolean {
  return e.piece_id != null && e.operation_caisse_id != null
}

// LA NOTE DE FRAIS EN TRÉSORERIE S'ÉCRIT FACE AU COMPTE DE L'EXPLOITANT (108000) : ce que le dirigeant a payé de
// sa poche, et qu'aucun mouvement du compte professionnel ne paie — la part `note_de_frais` de la pièce
// (lib/rattachement.ts). Elle n'avait AUCUNE contrepartie : sa charge restait seule au brouillon, l'écriture de la
// pièce déséquilibrée, et la validation refuse un exercice dont une écriture ne s'équilibre pas — en conseillant
// de « rapprocher son paiement », qui n'existe pas. Un dossier en trésorerie qui portait une seule note de frais ne
// pouvait donc pas être validé. Le 108000 est le compte du dirigeant en trésorerie (`compteDuDirigeant`), celui de
// ses virements personnels : ce qu'il paie pour le cabinet est un APPORT, comme ce qu'il en retire est un
// prélèvement — ni charge ni recette, et la 2035 compte la dépense à la date de la pièce, comme avant. Une note de
// frais remboursée par un virement du compte professionnel, et rapprochée de lui, n'a plus de part `note_de_frais` :
// la banque la paie, et cette ligne n'existe pas.
//
// La ligne SOLDE les autres — la charge, sa TVA et la banque de chaque paiement — au centime : l'écriture de la
// pièce s'équilibre EXACTEMENT, quelle que soit la répartition des centimes entre les dates. Datée comme la part
// qu'elle paie : la date de la pièce, sinon celle du dépôt, le repli de la charge (`centimesParDate`). C'est la
// part qui décide, et seule une note de frais en a une de ce nom (`rattachementsTresorerie`) : une garde sur le
// type de la pièce, écrite d'abord, n'ajoutait rien — sa mutation survivait.
export function ligneContrepartieDirigeant(
  dossierId: string, piece: Piece, autres: readonly Pick<LigneAGenerer, 'sens' | 'montant'>[],
  paiements: readonly Pick<PaiementDePiece, 'date' | 'montant'>[],
  // Le plan du dossier : le compte de l'exploitant est celui de son rôle (108000 par défaut).
  plan: PlanComptable,
): LigneAGenerer | null {
  const part = rattachementsTresorerie(piece, paiements).find((r) => r.source === 'note_de_frais')
  // Remboursée par la banque — en entier, ou à l'écart d'alignement près —, la note n'a plus de part à elle.
  if (!part) return null
  const solde = autres.reduce((s, l) => s + (l.sens === 'debit' ? 1 : -1) * Math.round(l.montant * 100), 0)
  if (solde === 0) return null
  return {
    dossier_id: dossierId, piece_id: piece.id, date: part.date ?? dateLocaleDe(piece.created_at),
    libelle: libelleDUnePiece(piece), statut: 'proposee', compte: plan.exploitant,
    montant: Math.abs(solde) / 100, sens: solde > 0 ? 'credit' : 'debit',
  }
}

// La ligne qui porte la contrepartie de la note de frais au brouillon : le compte de l'exploitant, sur une note de
// frais dont la catégorie n'est pas ce compte-là. Une note rangée dans une catégorie dont le compte EST le 108000 n'a
// pas de contrepartie à part — sa charge est déjà au compte du dirigeant, et l'écrire aussi en face annulerait l'une
// par l'autre : elle suit la règle de toute pièce, la banque de son paiement. La génération et le contrôle
// répondent par ce seul prédicat, sans quoi l'un écrirait ce que l'autre déclare « à régénérer ».
export function estContrepartieDirigeant(
  p: Pick<Piece, 'type_piece'>, cible: Pick<CibleComptable, 'compte'>, e: Pick<EcritureBrouillon, 'compte'>, plan: PlanComptable,
): boolean {
  return p.type_piece === 'note_frais' && e.compte === plan.exploitant && cible.compte !== plan.exploitant
}

// Ce qu'une pièce produit au brouillon selon le MODÈLE COMPTABLE du dossier — le seul point d'entrée de
// la génération et de la régénération (EcrituresTab). En trésorerie, la charge ou le produit datés comme
// la 2035 compte la pièce, une contrepartie banque par paiement, et la part d'une note de frais que le
// dirigeant a payée face au compte de l'exploitant ; en engagement, l'écriture de la facture à sa date et
// un règlement par paiement (lib/engagement.ts). Dans les deux modèles, les lignes de banque se déduisent
// des paiements : les reprendre ne perd rien.
//
// `paiements` : ceux de CETTE pièce, tirés de `paiementsDesPieces` — le type refuse une ligne du relevé
// filtrée sur `piece_id`, qui oublierait les parts des virements groupés.
//
// `banques` (MCB5, quatrième partie ; lib/banqueDuMouvement.ts) : la banque de chaque paiement par le relevé est le 512 du
// compte de SON mouvement — celui du rôle drapeau baissé, ou pour un dossier dont aucun compte ne tient son 512 : l'écriture
// d'hier, à l'octet près. Sans défaut. Une banque qui ne se sait pas (comptes en cours de lecture, illisibles, ou qui ne
// rendent pas le compte du mouvement) RETIENT la pièce : rien ne s'écrit d'elle (une liste vide), et l'appelant qui écrit
// le dit par `refusDesBanquesDesPaiements`, qu'il consulte d'abord — la base ne vérifie pas cette écriture, une charge
// sans sa banque ou une banque au mauvais 512 partiraient telles quelles.
//
// `parts` (conception 64, § 8, point 3 ; lib/partsPersonnellesDesMoteurs.ts) : la part personnelle des pièces, sans défaut.
// Absentes (le drapeau `PART_NON_DEDUCTIBLE_PREVUE` baissé), l'écriture d'hier à l'octet ; lues, une pièce qui en porte une
// s'écrit partagée (`lignesChargeProduitPourPiece`), et une pièce que sa part retient (`refusDeLaPartPersonnelle`) ne s'écrit
// pas — l'appelant qui écrit le dit, comme une banque qui ne se sait pas.
export function lignesPourPiece(
  dossierId: string, piece: Piece, cible: CibleComptable, assujettiTva: boolean,
  paiements: readonly PaiementDePiece[], modele: ModeleComptable, banques: BanquesDuDossier, parts: PartsPersonnelles,
): LigneAGenerer[] {
  if (refusDesBanquesDesPaiements(paiements, banques) !== null) return []
  if (refusDeLaPartPersonnelle(piece, parts, assujettiTva, modele) !== null) return []
  if (modele.mode === 'engagement') {
    // EN ENGAGEMENT, LE RELEVÉ SEUL RÈGLE : la base refuse le paiement par la caisse d'une pièce d'un dossier en engagement
    // (`regler_piece_par_la_caisse`, le refus de la trésorerie), dont le règlement viendrait au compte de tiers — et sa garde
    // n'admet, pour une contrepartie de caisse, que la ligne de la caisse, jamais la ligne de tiers d'un règlement.
    // Un paiement par la caisse ne fait donc ici aucun règlement : la facture reste à sa date, comme toujours en engagement.
    // Le drapeau levé, le règlement qui solde une facture porte son écart à part (lib/ecartsDeReglement.ts, ligne 31).
    return (ECARTS_DE_REGLEMENT_PREVUS ? lignesEngagementAvecEcarts : lignesEngagementPourPiece)(dossierId, piece, cible,
      assujettiTva, modele.compteNotesDeFrais, paiements.filter(estParLeReleve), modele.plan, banques)
  }
  return lignesTresoreriePourPiece(dossierId, piece, cible, assujettiTva, paiements, modele.plan, banques, parts)
}

// Le plan sous lequel s'écrit la contrepartie d'un paiement : celui de son mouvement pour un paiement par le relevé (le
// plan lui-même quand sa banque est celle du rôle), le plan du dossier pour la caisse. Une banque inconnue ne se rend pas
// ici : `lignesPourPiece` a retenu la pièce avant, et un détecteur ne juge pas la pièce.
function planDuPaiement(plan: PlanComptable, paiement: PaiementDePiece, banques: BanquesDuDossier): PlanComptable {
  if (!estParLeReleve(paiement)) return plan
  const p = planDuMouvement(plan, paiement, banques)
  return 'refus' in p ? plan : p.plan
}

function lignesTresoreriePourPiece(
  dossierId: string, piece: Piece, cible: CibleComptable, assujettiTva: boolean,
  paiements: readonly PaiementDePiece[], plan: PlanComptable, banques: BanquesDuDossier, parts: PartsPersonnelles,
): LigneAGenerer[] {
  const autres = [
    ...lignesChargeProduitPartagees(dossierId, piece, cible, assujettiTva, paiements, plan, parts),
    ...paiements.flatMap((p) => ligneContrepartieDuPaiement(dossierId, piece, p, planDuPaiement(plan, p, banques)) ?? []),
  ]
  const dirigeant = ligneContrepartieDirigeant(dossierId, piece, autres, paiements, plan)
  if (!dirigeant || !estContrepartieDirigeant(piece, cible, dirigeant, plan)) return autres
  // LA NOTE DE FRAIS DE L'EXPLOITANT QUI PORTE UNE PART PERSONNELLE (conception 64, § 6) : déjà face à son compte, sa part
  // personnelle s'y compense — à chaque date, les lignes au compte de l'exploitant se réunissent en une seule, leur solde, et
  // seule la part déductible reste en charge. Sans part, la seule contrepartie d'hier, à sa place.
  if (!autres.some((l) => l.compte === plan.exploitant)) return [...autres, dirigeant]
  return [...autres.filter((l) => l.compte !== plan.exploitant), ...compenseesParDate([...autres, dirigeant].filter((l) => l.compte === plan.exploitant))]
}

// Des lignes d'un même compte et d'une même pièce, réunies par date en leur solde (le débit positif), dans l'ordre de leur
// première date ; un solde nul ne fait pas de ligne (la base refuse un montant nul).
function compenseesParDate(lignes: readonly LigneAGenerer[]): LigneAGenerer[] {
  const parDate = new Map<string, { modele: LigneAGenerer; centimes: number }>()
  for (const l of lignes) {
    const centimes = (l.sens === 'debit' ? 1 : -1) * Math.round(l.montant * 100)
    const deja = parDate.get(l.date)
    if (deja) deja.centimes += centimes
    else parDate.set(l.date, { modele: l, centimes })
  }
  return [...parDate.values()].filter((x) => x.centimes !== 0).map(({ modele, centimes }) => ({
    ...modele, sens: centimes > 0 ? 'debit' : 'credit', montant: Math.abs(centimes) / 100,
  }))
}

// Les dates que les lignes d'une pièce DOIVENT porter, ou null quand l'une d'elles serait le repli sur
// la date de dépôt — un INSTANT lu dans le fuseau de qui génère, donc rien qu'on puisse opposer à une
// écriture générée ailleurs (voir analyserEcritures).
function datesAttendues(
  piece: Piece, cible: Pick<CibleComptable, 'paiementsSeuls'>, paiements: readonly PaiementDePiece[],
): Set<string> | null {
  // La pièce citée par une facture reprise (A8c4) : les dates de ses seuls paiements.
  const rattachements = rattachementsTresorerie(piece, paiements)
    .filter((r) => cible.paiementsSeuls !== true || r.source !== 'sans_paiement')
  if (rattachements.some((r) => r.date === null)) return null
  return new Set(rattachements.map((r) => r.date!))
}

// Solde d'un compte sur un ensemble d'écritures, dans le sens comptable normal de ce compte (débiteur
// pour une charge ou la TVA déductible, créditeur pour un produit ou la TVA collectée). Jamais une
// simple somme des montants (qui ignorerait le sens) : dès qu'une ligne au sens inverse apparaît — un
// avoir, un remboursement, voir lignesChargeProduitPourPiece — une somme aveugle additionnerait cette
// ligne au lieu de la soustraire, faussant silencieusement le total.
export function soldeCompte(ecritures: EcritureBrouillon[], compte: string, sensNormal: 'debit' | 'credit'): number {
  const lignes = ecritures.filter((e) => e.compte === compte)
  const debit = lignes.filter((e) => e.sens === 'debit').reduce((sum, e) => sum + e.montant, 0)
  const credit = lignes.filter((e) => e.sens === 'credit').reduce((sum, e) => sum + e.montant, 0)
  return sensNormal === 'debit' ? debit - credit : credit - debit
}

// Tolérance de 2 centimes pour l'arrondi flottant — un écart réel (frais bancaires, paiement
// partiel, pièce modifiée après génération...) est en général bien plus grand, donc quasiment jamais
// absorbé par cette marge. Elle ne sert plus qu'à COMPARER une écriture à ce que la pièce produirait aujourd'hui
// (la désynchronisation) : l'ÉQUILIBRE d'un groupe se juge au centime, en centimes entiers (`soldeEnCentimes`, BAL-Q1 (A)).
const EPSILON_EQUILIBRE = 0.02

// L'ÉQUILIBRE D'UN GROUPE D'ÉCRITURES D'UNE PIÈCE, AU CENTIME (BAL-Q1 (A), réponse du cabinet du 28/11/2026) : chaque montant
// ramené à ses centimes entiers AVANT la somme, comme la Balance des comptes et le FEC (article A47 A-1 : une écriture
// équilibrée). Une somme de flottants (0,10 + 0,20 − 0,30) laisse un bruit de l'ordre de 1e-17 : en centimes entiers il
// n'existe pas, et un centime réel d'écart se signale — la tolérance de deux centimes le taisait.
function soldeEnCentimes(lignes: readonly Pick<EcritureBrouillon, 'sens' | 'montant'>[]): number {
  return lignes.reduce((sum, r) => sum + (r.sens === 'debit' ? 1 : -1) * Math.round(r.montant * 100), 0)
}

export interface GroupeDesequilibre {
  pieceId: string
  solde: number
}

// LE REMÈDE D'UNE ÉCRITURE DÉSÉQUILIBRÉE (BALQ1-Q1 (A), réponse du cabinet du 28/11/2026). Jugée au centime (BAL-Q1), une
// écriture que la génération elle-même écrit peut se dire déséquilibrée : la pièce d'un dossier assujetti dont le hors taxe
// lu et la TVA ne font pas le TTC — la charge suit le hors taxe et la TVA, le paiement le TTC. « Régénérer » réécrirait le
// même centime : le remède est de corriger la pièce, son hors taxe, sa TVA ou son TTC. Exonéré, la charge est le TTC (lib/
// montantRetenu.ts) et ce désaccord ne déséquilibre rien. Les mots de l'onglet Écritures vivent ici, l'écran les affiche.
export type MontantsDeLaPiece = Pick<Piece, 'montant_ht' | 'montant_tva' | 'montant_ttc'>

export function horsTaxeEtTvaHorsDuTtc(piece: MontantsDeLaPiece, assujettiTva: boolean): boolean {
  const { montant_ht: ht, montant_tva: tva, montant_ttc: ttc } = piece
  if (!assujettiTva || ht == null || tva == null || ttc == null) return false
  return Math.round(ht * 100) + Math.round(tva * 100) !== Math.round(ttc * 100)
}

export function remedeDuDesequilibre(piece: MontantsDeLaPiece | null | undefined, assujettiTva: boolean): string {
  if (piece && horsTaxeEtTvaHorsDuTtc(piece, assujettiTva)) {
    return 'Son hors taxe et sa TVA ne font pas son TTC : corriger la pièce — son hors taxe, sa TVA ou son TTC —, puis régénérer son écriture.'
  }
  return 'Corriger la pièce si l’un de ses montants est faux — son hors taxe, sa TVA ou son TTC —, ou rapprocher le paiement qui manque, puis régénérer son écriture.'
}

export const MOTS_DES_ECRITURES_DESEQUILIBREES = {
  engagement: 'Une écriture de ces pièces ne s’équilibre pas au centime — le plus souvent une facture dont le hors taxe et la TVA ne font pas le TTC. Chaque écriture part sous son propre numéro dans le FEC, et une écriture déséquilibrée, même d’un centime, fait rejeter le fichier.',
  tresorerie: 'Le total des débits ne correspond pas, au centime, à celui des crédits sur ces pièces — un hors taxe et une TVA qui ne font pas le TTC payé, ou un mouvement bancaire d’un autre montant que la pièce (frais, paiement partiel...). Une écriture déséquilibrée, même d’un centime, fait rejeter le FEC.',
} as const

export interface AnalyseEcritures {
  // Écriture encore à moitié générée (charge/produit sans sa contrepartie banque) — pas forcément un
  // défaut, la pièce n'est peut-être pas encore rapprochée dans Banque.
  nbSansContrepartie: number
  // Ces pièces-là, par identifiant : en engagement, une facture qu'un lettrage fait à la main solde avec son avoir
  // n'attend plus de règlement, et l'écran qui les compte les retire (lib/lettrage.ts, `piecesLettreesALaMain`).
  piecesSansContrepartie: string[]
  // Écriture complète (contrepartie présente) dont le total débit ne correspond pas au total crédit.
  groupesDesequilibres: GroupeDesequilibre[]
  // Pièce modifiée depuis que son écriture a été générée — montant TTC, VENTILATION DE LA TVA,
  // CATÉGORIE ou DATE. Les trois derniers ne déplacent AUCUN total, donc rien d'autre ne peut les
  // voir : la catégorie change le compte qui part en FEC, la date change l'EXERCICE, et la TVA
  // change la répartition entre charge et TVA déductible à somme constante.
  piecesDesynchronisees: Piece[]
}

// Il y avait ici `tvaNettePourPeriode`, la TVA nette du brouillon sur une période, que les écrans
// comparaient à la TVA déclarée. Retirée le 28/09/2026 : le brouillon date la TVA à la PIÈCE et ne
// porte aucune écriture pour un bien immobilisé, donc il ne peut pas dire ce qu'une CA3 déposée sur
// les encaissements devait contenir. Une déclaration se compare désormais au calcul de SA période,
// avec la règle d'exigibilité du dossier (lib/declarationTva.ts).

// Ce qu'une pièce validée DOIT produire au brouillon, et sur quel compte. La règle vivait en
// DOUBLE, écrite à l'identique dans EcrituresTab et ChecklistTab — une règle recopiée deux fois
// n'attend pas de diverger, elle attend un troisième appelant. Elle porte les trois portes de la
// chaîne comptable (catégorie, compte de la catégorie, montant) plus une quatrième que rien ne
// nommait : une pièce enregistrée en immobilisation est un ACTIF, pas une charge courante — elle
// s'amortit, elle ne se déduit pas d'un coup.
//
// ET DEPUIS LE 01/10/2026 ELLE S'ÉCRIT QUAND MÊME, sur son compte d'IMMOBILISATION : c'est l'écriture
// d'acquisition. Elle était écartée de tout, donc ni l'actif ni le paiement de sa facture n'entraient au
// brouillon — le FEC amortissait un bien qu'il n'avait jamais vu entrer, et la banque de l'application
// dépassait le relevé de tout ce que les biens avaient coûté. `acquisitions` : la pièce de chaque bien, et
// le compte de sa nature — ou rien, pour un bien sans nature, qui ne s'écrit pas tant qu'on ne l'a pas
// choisie, et pour un bien acquis avant l'ouverture d'un dossier repris, que les à-nouveaux portent déjà.
// Sans valeur par défaut : une liste vide écrirait chaque bien en charge, sur sa catégorie.
//
// ET JAMAIS L'EXEMPLAIRE D'UNE FACTURE SOURCE (ligne 28.65, étape VF6a ; lib/facturesSources.ts) : sa vente s'écrit par sa
// facture et ses encaissements (VF4), et l'écrire aussi depuis la pièce la compterait deux fois — au FEC, à la balance, au
// bilan. Il sort AVANT tout le reste : ni catégorie, ni montant, ni bien n'y manque, rien ne s'y écrit. `sources`, sans
// valeur par défaut : un appelant qui l'oublierait générerait cette seconde vente. L'exemplaire d'une facture qui n'est
// pas source s'écrit comme hier.
export interface PieceAComptabiliser extends CibleComptable {
  piece: Piece
}

export function piecesAComptabiliser(
  piecesValidees: Piece[],
  categories: Categorie[],
  acquisitions: ReadonlyMap<string, AcquisitionDuBien>,
  sources: FacturesSources,
): PieceAComptabiliser[] {
  return piecesValidees.flatMap((piece): PieceAComptabiliser[] => {
    if (exemplaireDUneSource(piece, sources)) return []
    // UNE PIÈCE À 0 € N'A RIEN À COMPTABILISER. La base refuse une ligne nulle (`ecritures_brouillon_montant_positif`) :
    // comptée ici, elle restait « sans écriture » pour toujours — dans Écritures, où l'insertion d'un seul tenant de
    // « Générer les écritures manquantes » emportait tout le lot avec elle, et à la validation de son exercice, que
    // cette pièce bloquait sans qu'aucune génération puisse jamais l'écrire.
    if (piece.montant_ttc == null || piece.montant_ttc === 0) return []
    const acquisition = acquisitions.get(piece.id)
    if (acquisition) return acquisition.compte ? [{ piece, compte: acquisition.compte, immobilisation: true }] : []
    const compte = categories.find((c) => c.id === piece.categorie_id)?.compte_comptable
    return compte ? [{ piece, compte, immobilisation: false }] : []
  })
}

// Pourquoi une pièce validée ne doit plus rien produire au brouillon. L'ordre compte : une pièce
// immobilisée se lit en premier, sa catégorie ne décidant plus de rien. Depuis que l'acquisition s'écrit,
// deux biens seulement ne produisent rien : le bien SANS NATURE, dont le compte n'est pas connu — donc
// « Régénérer » ne saurait pas où écrire, et une écriture déjà passée sur la catégorie compte une charge de
// trop — et le bien REPRIS, acquis avant l'ouverture : la balance reprise le porte, et toute écriture de sa
// facture le compte une seconde fois (ou compte en charge un bien qui s'amortit).
//
// ET L'EXEMPLAIRE D'UNE FACTURE SOURCE (étape VF6a), désigné après que son écriture a été générée : sa vente s'écrit par sa
// facture (VF4), et l'écriture de la pièce la compte une seconde fois. Il se lit avant tout le reste — sa catégorie, son
// montant ou son bien ne décident plus de rien —, et « Régénérer » n'y réécrirait rien : retirer l'écriture est le seul
// geste juste. TOUTES ses lignes ouvertes sont sans objet, sa banque et son tiers compris : la pièce ne se règle plus,
// c'est la facture qui s'encaisse (G4, étape VF6b, le refusera en base).
export type MotifSansObjet =
  | 'exemplaire_d_une_facture_source' | 'bien_sans_nature' | 'bien_repris' | 'sans_categorie' | 'categorie_sans_compte' | 'sans_montant'

export interface EcritureSansObjet {
  piece: Piece
  motif: MotifSansObjet
  // Les lignes comptées en trop, celles du montant ci-dessous ; pour l'exemplaire d'une facture source, toutes ses lignes
  // ouvertes — sa banque et son tiers aussi —, celles que le retrait emporte.
  nbLignes: number
  // Débit − crédit des lignes hors banque : positif pour une charge, négatif pour un produit.
  // C'est exactement ce que le FEC, la balance et la 2035 comptent en trop.
  montant: number
}

function motifSansObjet(
  piece: Piece,
  categories: Categorie[],
  acquisitions: ReadonlyMap<string, AcquisitionDuBien>,
  sources: FacturesSources,
): MotifSansObjet | null {
  if (exemplaireDUneSource(piece, sources)) return 'exemplaire_d_une_facture_source'
  const acquisition = acquisitions.get(piece.id)
  if (acquisition) {
    if (acquisition.motif === 'repris') return 'bien_repris'
    if (acquisition.motif === 'sans_nature') return 'bien_sans_nature'
    return piece.montant_ttc == null ? 'sans_montant' : null
  }
  if (!piece.categorie_id) return 'sans_categorie'
  if (!categories.find((c) => c.id === piece.categorie_id)?.compte_comptable) return 'categorie_sans_compte'
  if (piece.montant_ttc == null) return 'sans_montant'
  return null
}

// QUATRIÈME CONTRÔLE, ET IL REGARDE LA PIÈCE DEPUIS L'ÉCRITURE. Les trois autres sont aveugles au
// même objet, en même temps, mais pas pour la même raison : les deux premiers ne jugent que la
// FORME du groupe (contrepartie présente, solde nul), or le groupe en question est parfaitement
// formé ; et le troisième juge bien la pièce, mais en partant de la liste éligible — dont celle-ci
// vient précisément de sortir. Rien ne supprime une écriture quand sa pièce est enregistrée en
// immobilisation — et c'est l'ordre naturel des gestes, puisqu'on découvre qu'un achat est un actif
// en ouvrant l'onglet Immobilisations, donc après avoir généré.
// CE QUE ÇA COÛTE EXACTEMENT, et la nuance vaut d'être écrite : la 2035 se calcule sur les PIÈCES et
// exclut déjà les immobilisées (voir declaration2035.ts) — elle est donc juste. Le FEC et la balance
// se calculent sur le BROUILLON et portent la charge entière. Les deux livrables décrivent alors
// deux résultats différents pour le même euro, et rien ne le dit : exactement l'incohérence que le
// cas `piece_id` nul a déjà coûtée une fois.
// C'est la même famille que `rupturesPisteAudit` (voir lib/pisteAudit.ts), appliquée à l'autre bout
// de la même relation.
//
// UNE LIGNE FIGÉE PAR LA VALIDATION N'EST PAS « SANS OBJET », ELLE EST VALIDÉE (ligne 26.6, étape d) : la base
// refuse de la retirer, donc la signaler laisserait un point en erreur que rien ne lève. Seules les lignes datées
// après la frontière (lib/validationExercice.ts) sont jugées et comptées — ce que « Retirer l'écriture » retire.
// Sans valeur par défaut : un appelant qui oublie la frontière offrirait de retirer ce que la base refuse.
export function ecrituresSansObjet(
  ecritures: EcritureBrouillon[],
  piecesValidees: Piece[],
  categories: Categorie[],
  acquisitions: ReadonlyMap<string, AcquisitionDuBien>,
  frontiere: string | null,
  // Le plan du dossier : la banque et les comptes de tiers qu'on écarte sont les siens.
  plan: PlanComptable,
  // Les factures sources du dossier (lib/facturesSources.ts), sans valeur par défaut : un appelant qui les oublierait
  // tairait l'écriture d'un exemplaire, qui compte sa vente une seconde fois.
  sources: FacturesSources,
): EcritureSansObjet[] {
  const tiers = comptesDeTiers(plan)
  const parPiece = new Map<string, EcritureBrouillon[]>()
  // Toutes les lignes ouvertes de chaque pièce, banque et tiers compris : celles d'un exemplaire de facture source, que le
  // retrait emporte toutes.
  const ouvertesParPiece = new Map<string, number>()
  for (const e of ecritures) {
    if (estFigee(e.date, frontiere)) continue
    if (e.piece_id) ouvertesParPiece.set(e.piece_id, (ouvertesParPiece.get(e.piece_id) ?? 0) + 1)
    // `piece_id` nul est le domaine de rupturesPisteAudit, pas d'ici. Et un mouvement bancaire est
    // RÉEL : ni la contrepartie banque (trésorerie) ni l'écriture de règlement (engagement, les deux
    // lignes qui désignent leur mouvement) ne disparaissent parce que la pièce a changé de nature.
    // Le paiement par la caisse aussi (étape C9a) : des espèces sorties ou entrées ne disparaissent pas non plus.
    if (!e.piece_id || e.compte === plan.banque || e.ligne_bancaire_id || estContrepartieCaisse(e)) continue
    // En engagement, la ligne de tiers de la facture (401, 411, compte de la note de frais) SOLDE la
    // charge dans son écriture : elle ne compte rien en trop, et la garder ferait rendre zéro à
    // `montant` — une facture immobilisée annoncée « 0,00 € compté au brouillon ». En trésorerie, la
    // contrepartie d'une note de frais au 108000 (`ligneContrepartieDirigeant`) la solde de même, et s'écarte
    // pour la même raison ; celle d'un virement personnel, sans pièce, est écartée plus haut.
    if (tiers.has(e.compte)) continue
    const groupe = parPiece.get(e.piece_id)
    if (groupe) groupe.push(e)
    else parPiece.set(e.piece_id, [e])
  }
  // Les pièces par identifiant, la première de chaque identifiant comme le `find` d'hier : chercher chaque pièce dans la
  // liste refaisait un parcours par groupe — un produit pièces × groupes, un tiers de la Vue d'ensemble sur une année de
  // 3 000 pièces (le banc de charge, 27/11/2026 ; chargeEmpreintes.test.ts garde le rendu à l'octet).
  const pieceParId = new Map<string, Piece>()
  for (const p of piecesValidees) if (!pieceParId.has(p.id)) pieceParId.set(p.id, p)
  const sansObjet: EcritureSansObjet[] = []
  for (const [pieceId, lignes] of parPiece) {
    const piece = pieceParId.get(pieceId)
    // Absente du jeu fourni : artefact de FILTRAGE, pas rupture — l'appelant ne charge que les
    // pièces validées, donc une pièce repassée « à valider » tomberait ici. La signaler ferait
    // crier au loup sur un choix de chargement, et un avertissement qui se trompe emporte dans son
    // discrédit les avertissements voisins qui, eux, disent vrai.
    if (!piece) continue
    const motif = motifSansObjet(piece, categories, acquisitions, sources)
    if (!motif) continue
    sansObjet.push({
      piece,
      motif,
      nbLignes: motif === 'exemplaire_d_une_facture_source' ? ouvertesParPiece.get(pieceId)! : lignes.length,
      montant: lignes.reduce((somme, e) => somme + (e.sens === 'debit' ? e.montant : -e.montant), 0),
    })
  }
  // L'exemplaire dont il ne reste que la banque ou le tiers — un règlement en engagement, une contrepartie en trésorerie :
  // ses lignes ne comptent rien en trop au produit, mais elles règlent une pièce qui ne se règle plus. Après les autres,
  // pour que l'ordre d'hier reste celui d'aujourd'hui.
  for (const [pieceId, nb] of ouvertesParPiece) {
    if (parPiece.has(pieceId)) continue
    const piece = piecesValidees.find((p) => p.id === pieceId)
    if (!piece || !exemplaireDUneSource(piece, sources)) continue
    sansObjet.push({ piece, motif: 'exemplaire_d_une_facture_source', nbLignes: nb, montant: 0 })
  }
  return sansObjet
}

// Trois contrôles d'intégrité sur le brouillon d'écritures, partagés entre EcrituresTab (où ils
// bloquent/alertent dans le détail) et ChecklistTab (vue d'ensemble du dossier) — un seul endroit où
// ces règles vivent. `aComptabiliser` : ce que chaque pièce validée doit produire, et sur quel
// compte (voir piecesAComptabiliser). Le quatrième, `ecrituresSansObjet`, est à part parce qu'il
// part de l'écriture et non de la pièce.
export function analyserEcritures(
  ecritures: EcritureBrouillon[], aComptabiliser: PieceAComptabiliser[], assujettiTva: boolean,
  // Les paiements de chaque pièce, parts de virements groupés comprises (`paiementsDesPieces`), qui
  // décident de la DATE qu'une écriture doit porter en trésorerie, et des lignes de BANQUE qu'une pièce
  // doit porter dans les deux modèles. Sans valeur par défaut : une liste vide ferait attendre la date de
  // facture partout, et signaler « à régénérer » toute écriture justement datée à son paiement.
  paiements: PaiementsDesPieces,
  // Le modèle comptable du dossier (lib/engagement.ts), qui décide de ce qu'une écriture DOIT
  // contenir. Sans valeur par défaut non plus : lu en trésorerie, le brouillon d'un dossier en
  // engagement ferait signaler « à régénérer » chacune de ses écritures justes.
  modele: ModeleComptable,
  // La frontière de validation (lib/validationExercice.ts) : une pièce qu'elle coupe ne se compare que sur ce
  // qui reste ouvert (`partieOuverteDesynchronisee`). Sans valeur par défaut : un appelant qui l'oublie ferait
  // dire « à régénérer » d'une écriture validée que rien ne réécrira plus.
  frontiere: string | null,
  // Les pièces exemplaires d'une facture source (lib/facturesSources.ts, `exemplairesDesSources`) : leur écriture est sans
  // objet (`ecrituresSansObjet`), et c'est là qu'elle se dit et se retire. La dire aussi « en attente de rapprochement »
  // enverrait chercher dans Banque le paiement d'une pièce qui ne se règle plus — c'est la facture qui s'encaisse ; la dire
  // « déséquilibrée » enverrait la régénérer. Sans valeur par défaut, comme les factures sources d'où elles se tirent.
  exemplaires: ReadonlySet<string>,
  // Les banques du dossier (MCB5, quatrième partie ; lib/banqueDuMouvement.ts) : une contrepartie de banque se reconnaît sur
  // l'ENSEMBLE des 512 du dossier (`comptesDeBanqueDuDossier`), et chaque paiement attend la sienne au 512 du compte de son
  // mouvement. Une pièce dont un paiement a une banque qui ne se sait pas n'est pas jugée « à régénérer » : la Checklist et
  // la validation se suspendent déjà sur des comptes lus en partie, Écritures le dit par un bandeau. Sans défaut.
  banques: BanquesDuDossier,
  // La part personnelle des pièces (conception 64, § 8, point 3), sans défaut : l'écriture attendue d'une pièce qui en porte une
  // est partagée (`lignesChargeProduitPourPiece`) — composée entière, comme hier, elle se dit « à régénérer ». Une pièce que sa
  // part retient (`refusDeLaPartPersonnelle`) n'est pas jugée : rien ne s'écrit d'elle, la génération le dit.
  parts: PartsPersonnelles,
): AnalyseEcritures {
  const piecesParGroupe = new Map<string, EcritureBrouillon[]>()
  for (const e of ecritures) {
    if (!e.piece_id || exemplaires.has(e.piece_id)) continue
    // Ajoutée en place : recopier le groupe à chaque ligne coûtait un tableau par ligne du brouillon (le banc de charge).
    const groupe = piecesParGroupe.get(e.piece_id)
    if (groupe) groupe.push(e)
    else piecesParGroupe.set(e.piece_id, [e])
  }
  // Une pièce dont aucune ligne ne touche la banque ET qu'aucun paiement ne règle : en trésorerie, la
  // charge sans sa contrepartie ; en engagement, la facture sans règlement. Un paiement que le
  // rapprochement ne connaît pas encore. Une pièce PAYÉE sans ligne de banque n'est pas « en attente de
  // rapprochement » — elle l'est déjà : son écriture est à régénérer, et c'est `piecesDesynchronisees`
  // qui la dit.
  //
  // En trésorerie, une NOTE DE FRAIS n'attend aucun rapprochement : la part que le dirigeant a payée s'écrit face
  // au compte de l'exploitant (`ligneContrepartieDirigeant`). Sans cette ligne — une écriture générée avant —,
  // elle n'est pas « en attente de rapprochement » : elle est à régénérer, et c'est `piecesDesynchronisees` qui le
  // dit. Seulement pour une note de frais du jeu fourni, rangée hors du 108000 (`estContrepartieDirigeant`) : une
  // pièce dont la catégorie porte ce compte — un achat classé en prélèvement personnel — l'y écrit en CHARGE, et la
  // prendre pour une contrepartie ferait dire « déséquilibrée » une pièce qui attend son paiement. Hors du jeu, le
  // type d'une pièce n'est pas connu : la banque seule fait foi, comme avant.
  const tresorerie = modele.mode === 'tresorerie'
  const { plan } = modele
  const comptesDeBanque = comptesDeBanqueDuDossier(plan, banques)
  const notesDeFrais = new Set(aComptabiliser
    .filter(({ piece, ...cible }) => tresorerie && estContrepartieDirigeant(piece, cible, { compte: plan.exploitant }, plan))
    .map(({ piece }) => piece.id))
  // La contrepartie d'un paiement par la CAISSE en est une aussi (étape C9a) : une pièce payée en espèces a la sienne,
  // au compte de la caisse, et rien ne la retient.
  const contrepartie = (pieceId: string, r: EcritureBrouillon) =>
    comptesDeBanque.has(r.compte) || estContrepartieCaisse(r) || (notesDeFrais.has(pieceId) && r.compte === plan.exploitant)
  const piecesSansContrepartie = [...piecesParGroupe.entries()]
    .filter(([pieceId, rows]) => !notesDeFrais.has(pieceId) && !rows.some((r) => contrepartie(pieceId, r)) && !paiements.has(pieceId))
    .map(([pieceId]) => pieceId)
  const nbSansContrepartie = piecesSansContrepartie.length

  // En trésorerie, l'équilibre se juge sur une écriture COMPLÈTE : une contrepartie banque, ou celle d'une note de
  // frais au compte de l'exploitant.
  const groupesDesequilibres = modele.mode === 'engagement'
    ? desequilibresEngagement(piecesParGroupe)
    : [...piecesParGroupe.entries()]
      .filter(([pieceId, rows]) => rows.some((r) => contrepartie(pieceId, r)))
      .map(([pieceId, rows]) => ({ pieceId, centimes: soldeEnCentimes(rows) }))
      .filter((g) => g.centimes !== 0)
      .map(({ pieceId, centimes }) => ({ pieceId, solde: centimes / 100 }))

  const piecesDesynchronisees = aComptabiliser.filter(({ piece, ...cible }) => {
    const groupe = piecesParGroupe.get(piece.id) ?? []
    const paiementsPiece = paiements.get(piece.id) ?? []
    if (refusDesBanquesDesPaiements(paiementsPiece, banques) !== null) return false
    if (refusDeLaPartPersonnelle(piece, parts, assujettiTva, modele) !== null) return false
    if (frontiere !== null) {
      const attendues = lignesPourPiece(piece.dossier_id, piece, cible, assujettiTva, paiementsPiece, modele, banques, parts)
      if ([...groupe, ...attendues].some((l) => estFigee(l.date, frontiere))) {
        return partieOuverteDesynchronisee(groupe, attendues, frontiere)
      }
    }
    return modele.mode === 'engagement'
      ? engagementDesynchronise(piece, cible, groupe, assujettiTva, paiementsPiece, modele.compteNotesDeFrais, plan, banques)
      : tresorerieDesynchronisee(piece, cible, groupe, assujettiTva, paiementsPiece, plan, banques, parts)
  }).map(({ piece }) => piece)

  return { nbSansContrepartie, piecesSansContrepartie, groupesDesequilibres, piecesDesynchronisees }
}

// UNE PIÈCE QUE LA FRONTIÈRE DE VALIDATION COUPE — une écriture validée, ou une écriture qu'elle devrait porter dans
// un exercice validé — ne se compare que sur ce qui reste OUVERT : ses lignes datées après la frontière, à celles
// qu'elle produirait aujourd'hui après la frontière, ligne pour ligne (date, compte, sens, montant au centime,
// mouvement). C'est exactement ce que « Régénérer » réécrit (`lignesOuvertes`), donc une écriture régénérée se
// déclare juste ; la part figée, elle, ne se réécrit plus. La comparer ferait dire « à régénérer », à jamais, d'une
// pièce dont la catégorie a changé de compte depuis la validation — sur un geste que la base refuse.
//
// Sans aucune ligne, la pièce n'est pas « à régénérer » mais à générer, et c'est la génération qui la prend
// (`ecrituresAGenerer`) — comme dans les deux modèles.
function partieOuverteDesynchronisee(
  groupe: readonly EcritureBrouillon[], attendues: readonly LigneAGenerer[], frontiere: string,
): boolean {
  if (groupe.length === 0) return false
  // Et l'opération de caisse d'une contrepartie de caisse (étape C9a) comme le mouvement d'une contrepartie de banque.
  const cle = (l: Pick<EcritureBrouillon, 'date' | 'compte' | 'sens' | 'montant'>
    & { ligne_bancaire_id?: string | null; operation_caisse_id?: string | null }) =>
    [l.date, l.compte, l.sens, Math.round(l.montant * 100), l.ligne_bancaire_id ?? '', l.operation_caisse_id ?? ''].join('|')
  const presentes = groupe.filter((e) => !estFigee(e.date, frontiere)).map(cle).sort()
  const ouvertes = lignesOuvertes(attendues, frontiere).map(cle).sort()
  return presentes.length !== ouvertes.length || presentes.some((c, i) => c !== ouvertes[i])
}

// CE QUE LA VALIDATION LAISSE ÉCRIRE : les lignes datées après la frontière. Les autres tomberaient dans un
// exercice validé, où la base refuse toute écriture (« aucune écriture ne s'y passe plus »).
export function lignesOuvertes<L extends { date: string }>(lignes: readonly L[], frontiere: string | null): L[] {
  return lignes.filter((l) => !estFigee(l.date, frontiere))
}

// LES ÉCRITURES À GÉNÉRER : celles des pièces qui n'en ont encore aucune (le bouton « Générer les écritures
// manquantes » d'Écritures). Une pièce dont une part au moins tomberait dans un exercice validé ne s'écrit pas
// entière : seule sa part ouverte s'écrit, et la pièce est NOMMÉE avec ce qui l'attend — l'écran dit pourquoi la
// génération ne l'écrit pas, ou pas entière.
//
// CE QUI L'ATTEND N'EST PAS LE MÊME POUR TOUTES, et l'écran ne doit rien promettre que le code ne fera pas :
// - `partielle` : sa part datée après la frontière s'écrit maintenant ;
// - `a_payer` : en trésorerie, une part attend son paiement (une facture de l'exercice validé arrivée après) — elle
//   s'écrira à la date de ce paiement, s'il est rapproché après la frontière ;
// - `note_de_frais` : une note de frais compte à sa date, qui tombe dans l'exercice validé — rien ne s'écrira ;
// - `payee` : en trésorerie, payée dans l'exercice validé — rien ne s'écrira ;
// - `facture` : en engagement, sa facture tombe dans l'exercice validé — rien ne s'écrira.
// Les trois dernières relèvent de l'exercice suivant (PCG, art. 1031-4), ce que l'application ne modélise pas.
export type SuiteDansUnExerciceValide = 'partielle' | 'a_payer' | 'note_de_frais' | 'payee' | 'facture'

export interface PieceDansUnExerciceValide {
  piece: Piece
  suite: SuiteDansUnExerciceValide
}

function suiteDansUnExerciceValide(
  piece: Piece, paiements: readonly PaiementDePiece[], modele: ModeleComptable, partielle: boolean,
): SuiteDansUnExerciceValide {
  if (partielle) return 'partielle'
  if (modele.mode === 'engagement') return piece.type_piece === 'note_frais' ? 'note_de_frais' : 'facture'
  // En trésorerie, d'après ce qui la date (lib/rattachement.ts) : une part sans paiement attend le sien, ce qui
  // l'emporte — un paiement à venir l'écrira ; une note de frais compte à sa date ; le reste est payé.
  const sources = new Set(rattachementsTresorerie(piece, paiements).map((r) => r.source))
  if (sources.has('sans_paiement')) return 'a_payer'
  if (sources.has('note_de_frais')) return 'note_de_frais'
  return 'payee'
}

export interface GenerationDesEcritures {
  // Les pièces qui reçoivent une écriture, et ce qui s'insère.
  pieces: Piece[]
  lignes: LigneAGenerer[]
  dansUnExerciceValide: PieceDansUnExerciceValide[]
  // Les pièces RETENUES parce que la banque d'un de leurs paiements ne se sait pas (MCB5, quatrième partie), avec le refus
  // à dire : rien ne s'écrit d'elles. Toujours vide drapeau baissé.
  banquesInconnues: { piece: Piece; refus: string }[]
  // Les pièces RETENUES par leur part personnelle (conception 64, § 8, point 3 ; `refusDeLaPartPersonnelle`), avec le refus à
  // dire : rien ne s'écrit d'elles. Toujours vide les parts absentes (le drapeau `PART_NON_DEDUCTIBLE_PREVUE` baissé).
  partsRetenues: { piece: Piece; refus: string }[]
  // Les pièces qui ATTENDENT LEUR PAIEMENT (`attendSonPaiement`, DEMO2-Q4) : rien ne s'écrit d'elles, et l'écran les compte
  // avant le clic et dans le bilan du geste (`phraseDesPiecesEnAttenteDePaiement`). Toujours vide en engagement.
  enAttenteDePaiement: Piece[]
}

// UNE PIÈCE VALIDÉE QU'AUCUN PAIEMENT NE RÈGLE ATTEND SON PAIEMENT, EN TRÉSORERIE (DEMO2-Q4 (A), réponse du cabinet du
// 02/12/2026). La génération écrivait sa charge — ou le produit d'une vente — SEULE, à la date de sa facture : une écriture
// qui ne s'équilibre pas, ni au brouillon, ni au FEC, que le contrôle disait « en attente de rapprochement » et que la
// validation refusait (« écriture déséquilibrée »). En trésorerie, une dépense compte à son paiement (CGI, art. 93, 1 ; la
// recette à son encaissement, art. 93, 1 aussi) : tant que rien ne la paie, rien ne s'écrit, et la pièce s'écrira entière,
// charge et banque, à la génération qui suit son paiement — rapproché dans Banque, ou réglé par la caisse.
//
// Aucun paiement : ni le relevé (un mouvement rapproché, la part d'un virement groupé ou d'un virement mixte), ni la caisse.
// Ni la poche de l'exploitant : la note de frais rangée hors de son compte s'équilibre face à lui (`estContrepartieDirigeant`)
// et ne l'attend pas ; rangée sous lui, elle suit la règle de toute pièce. La pièce citée par une facture reprise
// (`paiementsSeuls`, A8c4) ne s'écrit déjà qu'à ses paiements : elle n'attend rien de plus. EN ENGAGEMENT, RIEN : la facture
// s'écrit à sa date face au compte de tiers, équilibrée sans paiement.
//
// ÉTABLI ET LAISSÉ TEL QUEL : une pièce PAYÉE EN PARTIE, ou dont le paiement est défait par son rejet, a des paiements ; elle
// s'écrit comme hier, sa banque comprise (chaque mouvement du relevé s'écrit), le reste à la date de sa facture — une écriture
// que le contrôle dit « déséquilibrée » et que la validation retient (la question GEN-Q2).
export function attendSonPaiement(
  piece: Piece, cible: CibleComptable, paiements: readonly PaiementDePiece[], modele: ModeleComptable,
): boolean {
  if (modele.mode !== 'tresorerie' || paiements.length > 0 || cible.paiementsSeuls === true) return false
  return !estContrepartieDirigeant(piece, cible, { compte: modele.plan.exploitant }, modele.plan)
}

// Ce que l'écran dit des pièces qui attendent leur paiement, avant le clic et dans le bilan du geste ; rien sans elles.
export function phraseDesPiecesEnAttenteDePaiement(nombre: number): string | null {
  if (nombre <= 0) return null
  return nombre === 1
    ? '1 pièce validée attend son paiement : rien ne s’écrit pour elle. Son écriture viendra à la génération qui suivra '
      + 'son paiement, rapproché dans Banque ou réglé par la caisse.'
    : `${nombre} pièces validées attendent leur paiement : rien ne s’écrit pour elles. Leur écriture viendra à la génération `
      + 'qui suivra leur paiement, rapproché dans Banque ou réglé par la caisse.'
}

// LES PIÈCES QUE LA BANQUE D'UN PAIEMENT RETIENT (MCB5) ET CELLES QUE LEUR PART PERSONNELLE RETIENT (conception 64), comptées :
// les mêmes mots sous le bouton, avant le clic (où la première raison suit), et dans le bilan du geste. Nulles sans pièce.
// « ne l’écrit pas » au singulier : le gabarit d'hier, « ne [la|les] écrit », écrivait « ne la écrit ».
export function phraseDesBanquesInconnues(nombre: number): string | null {
  return nombre <= 0 ? null : accorderLeGroupe(nombre,
    'pièce[s] sans écriture [attend|attendent] de savoir sur quel compte de banque s’écrit [son|leur] paiement, et la génération ne [l’|les ]écrit pas')
}

export function phraseDesPartsRetenues(nombre: number): string | null {
  return nombre <= 0 ? null : accorderLeGroupe(nombre,
    'pièce[s] sans écriture [est|sont] [retenue|retenues] par [sa|leur] part personnelle, et la génération ne [l’|les ]écrit pas')
}

// LE BILAN DU GESTE « Générer les écritures manquantes », d'après ce que la génération a composé au clic : ce qui s'est écrit,
// puis ce qui attend son paiement, puis ce que la banque d'un paiement ou la part personnelle retient — rien de cela que le geste
// a écrit, ni qu'un second clic écrirait davantage. Les nombres sont ceux des paragraphes sous le bouton (mêmes phrases).
export function bilanDeLaGeneration(
  generation: Pick<GenerationDesEcritures, 'pieces' | 'lignes' | 'enAttenteDePaiement' | 'banquesInconnues' | 'partsRetenues'>,
): string {
  const n = generation.pieces.length
  const ecrites = n === 0
    ? 'Aucune écriture générée.'
    : `${accorderLeGroupe(generation.lignes.length, 'ligne[s] d’écriture générée[s]')} pour ${accorder(n, 'pièce')}.`
  const banques = phraseDesBanquesInconnues(generation.banquesInconnues.length)
  const parts = phraseDesPartsRetenues(generation.partsRetenues.length)
  return [
    ecrites,
    phraseDesPiecesEnAttenteDePaiement(generation.enAttenteDePaiement.length),
    banques === null ? null : `${banques}.`,
    parts === null ? null : `${parts}.`,
  ].filter((p): p is string => p !== null).join(' ')
}

export function ecrituresAGenerer(
  dossierId: string, aComptabiliser: readonly PieceAComptabiliser[], ecritures: readonly EcritureBrouillon[],
  assujettiTva: boolean, paiements: PaiementsDesPieces, modele: ModeleComptable,
  // Sans valeur par défaut : un appelant qui l'oublie enverrait à la base des lignes qu'elle refuse — et tout le
  // lot avec elles, l'insertion étant d'un seul tenant.
  frontiere: string | null,
  // Les banques du dossier (lib/banqueDuMouvement.ts), sans défaut : la contrepartie d'un paiement s'écrit au 512 du compte de
  // son mouvement, et une pièce dont une banque ne se sait pas est retenue et nommée (`banquesInconnues`).
  banques: BanquesDuDossier,
  // La part personnelle des pièces (conception 64, § 8, point 3), sans défaut : une pièce qui en porte une s'écrit partagée, et
  // une pièce que sa part retient est nommée (`partsRetenues`).
  parts: PartsPersonnelles,
): GenerationDesEcritures {
  const ecrites = new Set(ecritures.map((e) => e.piece_id).filter((id): id is string => !!id))
  const generation: GenerationDesEcritures = {
    pieces: [], lignes: [], dansUnExerciceValide: [], banquesInconnues: [], partsRetenues: [], enAttenteDePaiement: [],
  }
  for (const { piece, ...cible } of aComptabiliser) {
    if (ecrites.has(piece.id)) continue
    const paiementsDeLaPiece = paiements.get(piece.id) ?? []
    const refus = refusDesBanquesDesPaiements(paiementsDeLaPiece, banques)
    if (refus !== null) {
      generation.banquesInconnues.push({ piece, refus })
      continue
    }
    // PARTNDF-Q1 (A) : la note de frais de l'exploitant qui porte une part et qu'un ancien rapprochement fait payer par le relevé
    // est retenue comme une part qui ne se partage pas (`refusDeLaNoteRembourseeAvecSaPart`, lib/noteDeFraisEnTresorerie.ts).
    const refusDeLaPart = refusDeLaPartPersonnelle(piece, parts, assujettiTva, modele)
      ?? refusDeLaNoteRembourseeAvecSaPart(piece, paiementsDeLaPiece, parts, assujettiTva, modele.mode)
    if (refusDeLaPart !== null) {
      generation.partsRetenues.push({ piece, refus: refusDeLaPart })
      continue
    }
    const lignes = lignesPourPiece(dossierId, piece, cible, assujettiTva, paiementsDeLaPiece, modele, banques, parts)
    const ouvertes = lignesOuvertes(lignes, frontiere)
    if (ouvertes.length < lignes.length) {
      generation.dansUnExerciceValide.push({ piece, suite: suiteDansUnExerciceValide(piece, paiementsDeLaPiece, modele, ouvertes.length > 0) })
    }
    if (ouvertes.length === 0) continue
    // Après la frontière : une pièce sans paiement datée d'un exercice validé s'y dit déjà (« a_payer »), une seule fois.
    if (attendSonPaiement(piece, cible, paiementsDeLaPiece, modele)) {
      generation.enAttenteDePaiement.push(piece)
      continue
    }
    generation.pieces.push(piece)
    generation.lignes.push(...ouvertes)
  }
  return generation
}

// Les lignes de BANQUE d'une pièce suivent-elles exactement ses paiements ? Une contrepartie par paiement
// non nul — ni une de moins, ni une de plus —, désignée par son mouvement, à sa date et à son montant
// signé (un débit est une entrée). C'est la même question dans les deux modèles : la contrepartie d'un
// paiement en trésorerie, la ligne de banque d'un règlement en engagement.
//
// LE MONTANT AUTANT QUE LE MOUVEMENT, et c'est la part d'un virement groupé qui l'impose : la régler de
// nouveau avec d'autres montants laisse le même mouvement en face de la même pièce, et une comparaison des
// seuls identifiants déclarerait juste une banque restée sur l'ancienne part. Une ligne de banque qui ne
// désigne plus aucun mouvement (le mouvement supprimé, la clé mise à nul) n'est la contrepartie de rien.
//
// ET LA CAISSE DE MÊME (étape C9a) : les lignes de caisse d'une pièce suivent ses paiements par la caisse, une par
// opération, à sa date et à son montant — `contrepartiesSuiventLesPaiements`, la même question sur l'autre clé.
//
// ET LE COMPTE DE CHAQUE CONTREPARTIE (MCB5, quatrième partie) : le 512 du compte du mouvement qu'elle désigne
// (`planDuMouvement`), jamais un autre 512 du dossier — une banque écrite au rôle pour un mouvement du livret laisserait le
// livret sans sa sortie et le compte courant avec. Drapeau baissé, le compte du rôle partout : la question d'hier, les
// lignes étant déjà choisies sur ce compte.
function banqueSuitLesPaiements(
  lignesBanque: readonly EcritureBrouillon[], paiements: readonly PaiementDePiece[], plan: PlanComptable, banques: BanquesDuDossier,
): boolean {
  const releve = paiements.filter(estParLeReleve)
  const banqueDe = new Map(releve.map((m) => [m.id, planDuPaiement(plan, m, banques).banque]))
  if (lignesBanque.some((e) => e.ligne_bancaire_id != null && banqueDe.has(e.ligne_bancaire_id)
    && banqueDe.get(e.ligne_bancaire_id) !== e.compte)) return false
  return contrepartiesSuiventLesPaiements(lignesBanque, (e) => e.ligne_bancaire_id ?? null,
    releve.map((m) => ({ cle: m.id, date: m.date, montant: m.montant })))
}

function caisseSuitLesPaiements(lignesCaisse: readonly EcritureBrouillon[], paiements: readonly PaiementDePiece[]): boolean {
  return contrepartiesSuiventLesPaiements(lignesCaisse, (e) => e.operation_caisse_id ?? null,
    paiements.flatMap((m) => (m.origine === 'caisse' ? [{ cle: m.operation_caisse_id, date: m.date, montant: m.montant }] : [])))
}

function contrepartiesSuiventLesPaiements(
  lignes: readonly EcritureBrouillon[], cleDe: (e: EcritureBrouillon) => string | null,
  paiements: readonly { cle: string; date: string; montant: number }[],
): boolean {
  const attendus = new Map(paiements.filter((m) => m.montant !== 0).map((m) => [m.cle, m]))
  const presents = new Map<string, { montant: number; dates: Set<string> }>()
  for (const e of lignes) {
    const cle = cleDe(e)
    if (!cle) return false
    const present = presents.get(cle) ?? { montant: 0, dates: new Set<string>() }
    present.montant += e.sens === 'debit' ? e.montant : -e.montant
    present.dates.add(e.date)
    presents.set(cle, present)
  }
  if (attendus.size !== presents.size) return false
  for (const [cle, paiement] of attendus) {
    const present = presents.get(cle)
    if (!present || Math.abs(present.montant - paiement.montant) > EPSILON_EQUILIBRE) return false
    if (present.dates.size !== 1 || !present.dates.has(paiement.date)) return false
  }
  return true
}

// Le TTC et la TVA que l'écriture d'une pièce doit porter, signés par rapport à son sens. Ceux de la pièce — mais la pièce
// citée par une facture reprise (étape A8c4, `paiementsSeuls`) ne s'écrit qu'à ses paiements : les siens sont ceux que la
// génération écrit. Comparée à la pièce entière, l'écriture juste d'une pièce payée en partie avant la reprise se disait
// « à régénérer » pour toujours, « Régénérer » réécrivant la même (trouvé le 11/11/2026 en alignant l'assistant).
//
// ET LA PIÈCE QUI PORTE UNE PART PERSONNELLE (conception 64, § 8, point 3) : sa TVA est celle de la part professionnelle, et le
// total que ses lignes jugées portent est celui que la génération y écrit — ses lignes au compte de l'exploitant comprises,
// sauf pour la note de frais face à lui, dont elles se jugent avec sa contrepartie (`estContrepartieDirigeant`).
function attenduDeLaPiece(
  p: Piece, cible: CibleComptable, assujettiTva: boolean, paiementsPiece: readonly PaiementDePiece[], plan: PlanComptable,
  parts: PartsPersonnelles,
): { ttc: number; tva: number } {
  const partagee = partageDansLesMoteurs(p, parts, assujettiTva).etat === 'partagee'
  if (cible.paiementsSeuls !== true && !partagee) return { ttc: p.montant_ttc!, tva: tvaVentilee(p, assujettiTva) }
  const sensPiece: 'debit' | 'credit' = p.type_piece === 'vente' ? 'credit' : 'debit'
  const compteTva = compteTvaDe(p, cible.immobilisation, plan)
  const generees = lignesChargeProduitPartagees(p.dossier_id, p, cible, assujettiTva, paiementsPiece, plan, parts)
    .filter((l) => !estContrepartieDirigeant(p, cible, l, plan))
  const somme = (ls: readonly LigneAGenerer[]) => ls.reduce((s, l) => s + (l.sens === sensPiece ? l.montant : -l.montant), 0)
  return { ttc: somme(generees), tva: somme(generees.filter((l) => l.compte === compteTva)) }
}

// En TRÉSORERIE, ce qui rend l'écriture d'une pièce périmée : son compte, sa TVA, ses dates ou son
// total ne sont plus ceux que la pièce produirait aujourd'hui, ou ses contreparties banque ne sont plus
// ses paiements.
function tresorerieDesynchronisee(
  p: Piece, cible: CibleComptable, groupe: readonly EcritureBrouillon[], assujettiTva: boolean,
  paiementsPiece: readonly PaiementDePiece[], plan: PlanComptable, banques: BanquesDuDossier, parts: PartsPersonnelles,
): boolean {
  // La contrepartie d'une note de frais au compte de l'exploitant est une contrepartie, comme la banque : elle se
  // compare à part, à la fin. Celle d'un paiement par la caisse aussi (étape C9a). Et la banque est l'un des 512 du
  // dossier (MCB5, quatrième partie) : la contrepartie d'un mouvement du livret n'est pas une charge.
  const comptesDeBanque = comptesDeBanqueDuDossier(plan, banques)
  const lignes = groupe.filter((e) => !comptesDeBanque.has(e.compte) && !estContrepartieCaisse(e) && !estContrepartieDirigeant(p, cible, e, plan))
  // Pas encore générée — pas une désynchronisation. Des contreparties SANS leur charge, en revanche, en
  // sont une : la génération ne les produit jamais ainsi, et « Régénérer » reconstruit les deux.
  if (lignes.length === 0) return groupe.length > 0
  // Signé par rapport au sens naturel de la pièce (achat = débit, vente = crédit) : une simple somme
  // des montants (toujours positifs) donnerait un faux "désynchronisée" sur une pièce à montant
  // négatif (avoir, remboursement), dont les lignes sont correctement enregistrées au sens inverse
  // par lignesChargeProduitPourPiece — pas en écart, juste du signe attendu pour ce cas-là.
  const sensPiece: 'debit' | 'credit' = p.type_piece === 'vente' ? 'credit' : 'debit'
  // LE COMPTE AUTANT QUE LE MONTANT. Recatégoriser une pièce déjà validée est un geste courant,
  // et rien ne réécrit l'écriture : elle reste sur l'ANCIEN compte. Or le total, lui, ne bouge pas
  // d'un centime — un contrôle qui ne regarde que le montant déclare donc « synchronisée » une
  // écriture qui partira en FEC sur un compte que la pièce ne désigne plus, pendant que Clôture et
  // la 2035 lisent le poste 2035 de la catégorie ACTUELLE. Deux livrables, deux réponses, aucun
  // signal — c'est mot pour mot l'incohérence que rupturesPisteAudit a déjà coûté une fois.
  //
  // Et le compte de TVA est celui que la génération écrit (`compteTvaDe`) : la facture d'un bien passe en
  // 445620, celle d'une charge en 445660 — une pièce immobilisée après coup change de compte de TVA autant
  // que de compte de charge.
  const compteTva = compteTvaDe(p, cible.immobilisation, plan)
  // Et la part personnelle d'une pièce (conception 64, § 8, point 3) au compte de l'exploitant : une ligne que la génération
  // écrit, seulement là où la pièce en porte une.
  const partagee = partageDansLesMoteurs(p, parts, assujettiTva).etat === 'partagee'
  const surUnAutreCompte = lignes.some((e) => e.compte !== cible.compte && e.compte !== compteTva
    && !(partagee && e.compte === plan.exploitant))
  if (surUnAutreCompte) return true
  // ET LA VENTILATION DE LA TVA, QUE LE TOTAL NE PEUT PAS VOIR — le panneau annonçait pourtant
  // « montant, TVA » depuis toujours. Corriger `montant_tva` en gardant le TTC laisse le total du
  // groupe RIGOUREUSEMENT INCHANGÉ (les deux lignes se compensent) et les comptes identiques : ni
  // la comparaison de montant ni celle de compte ne peut en dire un mot. Même silence quand la TVA
  // est ajoutée ou effacée après coup, le nombre de lignes changeant sans que leur somme bouge.
  // Ce que ça coûte : la charge et la TVA déductible partent FAUSSES en FEC et en balance, à somme
  // juste — pendant que la 2035, calculée sur les pièces, dit autre chose. Encore deux livrables
  // pour un seul euro.
  // On compare la TVA ENREGISTRÉE à celle que la pièce annonce (0 quand elle n'en porte pas, ce
  // qui couvre d'un coup l'ajout et l'effacement) ; signée comme le total, sinon un avoir passerait
  // pour un écart. Démontré sur une pièce réelle du schéma : 57,00 € portés en charge entière alors
  // que la pièce annonce 50,91 + 6,09 de TVA, total juste, compte juste, contrôle muet.
  // La TVA ATTENDUE est celle que la génération ventile, donc zéro pour un dossier exonéré : sans
  // quoi une écriture juste, au TTC sur une seule ligne, serait signalée « à régénérer » à jamais,
  // et une écriture qui ventile encore sa TVA en 445660 ne le serait pas.
  const tvaEnregistree = lignes
    .filter((e) => e.compte === compteTva)
    .reduce((sum, e) => sum + (e.sens === sensPiece ? e.montant : -e.montant), 0)
  const attendu = attenduDeLaPiece(p, cible, assujettiTva, paiementsPiece, plan, parts)
  if (Math.abs(tvaEnregistree - attendu.tva) > EPSILON_EQUILIBRE) return true
  // LA DATE AUTANT QUE LE COMPTE, ET ELLE COÛTE PLUS CHER QUE LUI. Une pièce validée sans date
  // reçoit une écriture datée de son DÉPÔT (le repli de lignesChargeProduitPourPiece) ; « Retrouver
  // les dates manquantes » écrit ensuite `date_piece` sans toucher à l'écriture — par conception,
  // c'est ce qui la rend sûre à lancer sur un dossier déjà relu à la main. Rien ne réconcilie les
  // deux, et corriger à la main la date d'une pièce déjà générée fait exactement pareil.
  // Le compte, lui, gardait au moins la bonne année. Ici non : sur les pièces réelles du projet, le
  // dépôt suit la date de la pièce de 549 jours en MÉDIANE (1 336 au maximum) et 68 pièces tombent
  // dans une autre année civile. L'écriture part donc dans le mauvais EXERCICE — le filtre
  // d'exercice et le FEC lisent `e.date`, pendant que Clôture et la 2035 lisent `date_piece`. Le
  // FEC embarque même la contradiction sur UNE SEULE LIGNE, sa colonne PieceDate venant de la
  // pièce et EcritureDate de l'écriture.
  // On ne compare QUE si la pièce porte une date : sans date elle ne prétend à aucun exercice, donc
  // il n'y a rien à contredire — et comparer au repli ferait crier au loup dès qu'une écriture a
  // été générée dans un autre fuseau que celui qui la relit, `dateLocaleDe` lisant un INSTANT.
  //
  // ET LA DATE ATTENDUE EST CELLE DU PAIEMENT QUAND LE RAPPROCHEMENT LA CONNAÎT (lib/rattachement.ts,
  // la règle de la 2035) : une écriture générée avant son rapprochement, restée à la date de
  // facture, compterait dans l'exercice de la facture pendant que la 2035 la compte dans celui du
  // paiement. Les dates présentes doivent être EXACTEMENT celles attendues — une par part de la
  // pièce, et aucune autre.
  //
  // ET LES MONTANTS DE CHAQUE DATE, que ni le total ni l'ensemble des dates ne voient : à chaque date, ce que la charge
  // et sa TVA portent sur chaque compte est ce que la génération y écrit, au centime. Générée avant que la TVA d'une
  // date complète sa charge, l'écriture d'une pièce de 40 € TTC payée 20 + 20 portait 16,67 + 3,34 face à 20,00 de
  // banque — juste au total, fausse à chaque date, donc déséquilibrée dans chacun des exercices qu'elle traverse, ce
  // que la validation refuse ; et « Régénérer », qui la répare, ne se proposait pas. On compare le SOLDE de chaque
  // compte à chaque date, pas le découpage en lignes — deux lignes de 60 € valent une de 120 €, deux qui s'annulent ne
  // valent rien, comme une part que la génération arrondit à zéro et que la base refuserait —, et la date n'entre dans
  // la comparaison que si chaque part de la pièce en a une.
  const dateComparee = datesAttendues(p, cible, paiementsPiece) !== null
  const soldesParDate = (ls: readonly Pick<EcritureBrouillon, 'date' | 'compte' | 'sens' | 'montant'>[]) => {
    const soldes = new Map<string, number>()
    for (const l of ls) {
      const cle = `${dateComparee ? l.date : ''}|${l.compte}`
      soldes.set(cle, (soldes.get(cle) ?? 0) + (l.sens === 'debit' ? 1 : -1) * Math.round(l.montant * 100))
    }
    return [...soldes].filter(([, centimes]) => centimes !== 0).map(([cle, centimes]) => `${cle}|${centimes}`).sort()
  }
  const presentes = soldesParDate(lignes)
  // Les lignes de la note de frais au compte de l'exploitant — sa part personnelle — se jugent avec sa contrepartie, à la fin.
  const chargesGenerees = lignesChargeProduitPartagees(p.dossier_id, p, cible, assujettiTva, paiementsPiece, plan, parts)
    .filter((l) => !estContrepartieDirigeant(p, cible, l, plan))
  const generees = soldesParDate(chargesGenerees)
  if (presentes.length !== generees.length || presentes.some((c, i) => c !== generees[i])) return true
  // ET LE DÉCOUPAGE D'UNE DATE ENTRE SES RÈGLEMENTS (lot FEC22c2), que les soldes ne voient pas : là où la génération écrit
  // plusieurs lignes d'un même compte à une même date — une ligne par règlement, les quatre champs d'un BNC exportés —, les
  // lignes présentes doivent être celles-là, au centime. Une charge générée avant, d'une seule ligne pour deux règlements,
  // ne se fige pas (la validation fige un mode par ligne, et la refuse : `defautsDeNumerotation`) : « Régénérer » doit se
  // proposer. Ailleurs — et partout le drapeau baissé, où la génération n'écrit qu'une ligne par date et par compte —, rien
  // de plus que les soldes.
  if (dateComparee && decoupageDiffere(lignes, chargesGenerees)) return true
  const total = lignes.reduce((sum, e) => sum + (e.sens === sensPiece ? e.montant : -e.montant), 0)
  if (Math.abs(total - attendu.ttc) > EPSILON_EQUILIBRE) return true
  // ET UNE CONTREPARTIE BANQUE PAR PAIEMENT. Le rapprochement n'en écrivait qu'une par pièce — celle du
  // premier paiement —, donc une pièce payée en deux fois, ou réglée en partie par un virement groupé,
  // gardait une écriture déséquilibrée que rien ne savait compléter. « Régénérer » réécrit désormais la
  // banque avec la charge, depuis les paiements.
  if (!banqueSuitLesPaiements(groupe.filter((e) => comptesDeBanque.has(e.compte)), paiementsPiece, plan, banques)) return true
  // ET UNE CONTREPARTIE CAISSE PAR PAIEMENT PAR LA CAISSE (étape C9a), sur le compte de la caisse DU PLAN : une ligne qui
  // ne suit plus son opération — un paiement retiré, une ligne de moins, un plan qui a changé de compte — se régénère.
  const lignesCaisse = groupe.filter(estContrepartieCaisse)
  if (lignesCaisse.some((e) => e.compte !== plan.caisse) || !caisseSuitLesPaiements(lignesCaisse, paiementsPiece)) return true
  // ET LA CONTREPARTIE D'UNE NOTE DE FRAIS AU COMPTE DE L'EXPLOITANT — celle que la génération écrit, ni une de plus
  // ni une de moins : absente d'une écriture générée avant, elle laisse la pièce déséquilibrée et la validation de
  // son exercice impossible ; restée après un remboursement rapproché, elle compterait deux fois ce que la banque
  // paie déjà. La date ne se compare que sur une pièce datée — sans date, c'est celle du dépôt, un instant lu dans
  // le fuseau de qui génère (voir la date ci-dessus).
  const cle = (l: Pick<EcritureBrouillon, 'date' | 'sens' | 'montant'>) =>
    [p.date_piece ? l.date : '', l.sens, Math.round(l.montant * 100)].join('|')
  const dirigeantPresent = groupe.filter((e) => estContrepartieDirigeant(p, cible, e, plan)).map(cle).sort()
  const dirigeantAttendu = lignesTresoreriePourPiece(p.dossier_id, p, cible, assujettiTva, paiementsPiece, plan, banques, parts)
    .filter((l) => estContrepartieDirigeant(p, cible, l, plan)).map(cle).sort()
  return dirigeantPresent.length !== dirigeantAttendu.length || dirigeantPresent.some((c, i) => c !== dirigeantAttendu[i])
}

// Les lignes présentes d'une date et d'un compte où la génération en écrit plusieurs ne sont-elles pas celles-là ? Comparées
// en multiensemble de centimes signés (le débit positif) : l'identifiant d'une ligne n'y entre pas.
function decoupageDiffere(
  presentes: readonly Pick<EcritureBrouillon, 'date' | 'compte' | 'sens' | 'montant'>[],
  generees: readonly Pick<LigneAGenerer, 'date' | 'compte' | 'sens' | 'montant'>[],
): boolean {
  const parCle = (ls: readonly Pick<EcritureBrouillon, 'date' | 'compte' | 'sens' | 'montant'>[]) => {
    const carte = new Map<string, number[]>()
    for (const l of ls) {
      const cle = `${l.date}|${l.compte}`
      carte.set(cle, [...(carte.get(cle) ?? []), (l.sens === 'debit' ? 1 : -1) * Math.round(l.montant * 100)])
    }
    return carte
  }
  const attendu = parCle(generees)
  const present = parCle(presentes)
  return [...attendu].some(([cle, centimes]) => {
    if (centimes.length < 2) return false
    const a = [...centimes].sort((x, y) => x - y)
    const b = [...(present.get(cle) ?? [])].sort((x, y) => x - y)
    return a.length !== b.length || a.some((c, i) => c !== b[i])
  })
}

// En ENGAGEMENT (lib/engagement.ts), ce qu'une pièce doit porter au brouillon : l'écriture de sa
// FACTURE — sa charge ou son produit, sa TVA, et le compte de tiers qui porte le TTC, toutes à la date
// de facture — et un RÈGLEMENT par mouvement rapproché, sur ce même compte de tiers. Les questions de la
// trésorerie (compte, TVA, date, montant), plus deux qu'elle n'a pas : le compte de tiers suit le TYPE
// de la pièce — un achat devenu note de frais quitte le 401 —, et les règlements suivent les
// RAPPROCHEMENTS — un mouvement rapproché sans règlement laisserait au 401 une dette déjà payée, et un
// règlement que plus rien ne rapproche en solderait une qui court encore.
function engagementDesynchronise(
  p: Piece, cible: CibleComptable, groupe: readonly EcritureBrouillon[], assujettiTva: boolean,
  paiementsPiece: readonly PaiementDePiece[], compteNotesDeFrais: CompteNotesDeFrais, plan: PlanComptable, banques: BanquesDuDossier,
): boolean {
  const comptesDeBanque = comptesDeBanqueDuDossier(plan, banques)
  const facture = groupe.filter((e) => !e.ligne_bancaire_id && !comptesDeBanque.has(e.compte))
  const reglements = groupe.filter((e) => e.ligne_bancaire_id)
  // Pas encore générée — pas une désynchronisation. Des règlements SANS leur facture, en revanche, en
  // sont une : la génération ne les produit jamais ainsi, et « Régénérer » reconstruit les deux.
  if (facture.length === 0) return reglements.length > 0
  const tiers = compteDeTiers(p, compteNotesDeFrais, cible.immobilisation, plan)
  const sensPiece: 'debit' | 'credit' = p.type_piece === 'vente' ? 'credit' : 'debit'
  const sensTiers: 'debit' | 'credit' = sensPiece === 'debit' ? 'credit' : 'debit'
  const signe = (e: EcritureBrouillon, sens: 'debit' | 'credit') => (e.sens === sens ? e.montant : -e.montant)
  const compteTva = compteTvaDe(p, cible.immobilisation, plan)
  const estTva = (e: EcritureBrouillon) => e.compte === compteTva

  if (facture.some((e) => e.compte !== cible.compte && e.compte !== tiers && !estTva(e))) return true
  const tvaEnregistree = facture.filter(estTva).reduce((sum, e) => sum + signe(e, sensPiece), 0)
  if (Math.abs(tvaEnregistree - tvaVentilee(p, assujettiTva)) > EPSILON_EQUILIBRE) return true
  // La date de la FACTURE, sur toutes ses lignes. Sans date de pièce, le repli sur la date de dépôt est
  // un instant lu dans le fuseau de qui génère : rien qu'on puisse opposer à une écriture (voir la même
  // règle en trésorerie).
  if (p.date_piece && facture.some((e) => e.date !== p.date_piece)) return true
  const totalPiece = facture.filter((e) => e.compte !== tiers).reduce((sum, e) => sum + signe(e, sensPiece), 0)
  if (Math.abs(totalPiece - p.montant_ttc!) > EPSILON_EQUILIBRE) return true
  const totalTiers = facture.filter((e) => e.compte === tiers).reduce((sum, e) => sum + signe(e, sensTiers), 0)
  if (Math.abs(totalTiers - p.montant_ttc!) > EPSILON_EQUILIBRE) return true

  // Exactement les paiements de la pièce — ni un de moins, ni un de plus —, sur son compte de tiers
  // ACTUEL, et chacun à son montant : un paiement de zéro euro n'écrit aucun règlement.
  // Le relevé seul règle en engagement (`lignesPourPiece`) : un paiement par la caisse n'y attend aucun règlement.
  // LE DRAPEAU LEVÉ (ligne 31, lib/ecartsDeReglement.ts), les règlements sont EXACTEMENT ceux que la composition écrit,
  // ligne pour ligne — leurs mouvements, leurs comptes, leurs sens et leurs montants au centime, l'écart à part compris :
  // un règlement écrit avant un paiement plus récent, qui porte encore l'écart, se dit « à régénérer ».
  if (ECARTS_DE_REGLEMENT_PREVUS) {
    const composes = lignesEngagementAvecEcarts(p.dossier_id, p, cible, assujettiTva, compteNotesDeFrais,
      paiementsPiece.filter(estParLeReleve), plan, banques).filter((l) => l.ligne_bancaire_id)
    const cle = (l: { ligne_bancaire_id?: string | null; compte: string; sens: string; montant: number }) =>
      `${l.ligne_bancaire_id}|${l.compte}|${l.sens}|${Math.round(l.montant * 100)}`
    const attendues = composes.map(cle).sort()
    const presentes = reglements.map(cle).sort()
    return attendues.length !== presentes.length || attendues.some((c, i) => c !== presentes[i])
  }
  const attendus = new Set(paiementsPiece.filter(estParLeReleve).filter((m) => m.montant !== 0).map((m) => m.id))
  const presents = new Set(reglements.map((e) => e.ligne_bancaire_id!))
  if (attendus.size !== presents.size || [...attendus].some((id) => !presents.has(id))) return true
  if (reglements.some((e) => !comptesDeBanque.has(e.compte) && e.compte !== tiers)) return true
  return !banqueSuitLesPaiements(reglements.filter((e) => comptesDeBanque.has(e.compte)), paiementsPiece, plan, banques)
}

// En engagement, CHAQUE écriture s'équilibre seule — la facture comme chaque règlement
// (lib/engagement.ts) — et chacune partira sous son propre numéro dans le FEC, où une écriture
// déséquilibrée fait rejeter le fichier : on les juge donc une par une, et non le groupe de la pièce,
// dont la somme pourrait masquer deux écarts qui se compensent. Le solde rendu est celui de la
// première qui ne s'équilibre pas, la facture d'abord.
function desequilibresEngagement(groupes: ReadonlyMap<string, readonly EcritureBrouillon[]>): GroupeDesequilibre[] {
  const desequilibres: GroupeDesequilibre[] = []
  for (const [pieceId, lignes] of groupes) {
    // Au centime, en centimes entiers (BAL-Q1 (A)) : chaque écriture part sous son numéro au FEC.
    const soldes = new Map<string, number>()
    for (const e of lignes) {
      const ecriture = e.ligne_bancaire_id ?? ''
      soldes.set(ecriture, (soldes.get(ecriture) ?? 0) + soldeEnCentimes([e]))
    }
    const ordre = [...soldes.keys()].sort()
    const premier = ordre.find((cle) => soldes.get(cle)! !== 0)
    if (premier !== undefined) desequilibres.push({ pieceId, solde: soldes.get(premier)! / 100 })
  }
  return desequilibres
}

export interface LigneBalance {
  compte: string
  libelle: string
  nbEcritures: number
  totalDebit: number
  totalCredit: number
  // Positif = solde débiteur, négatif = solde créditeur — jamais réparti sur deux colonnes ici
  // (contrairement à soldeCompte, qui a besoin de connaître le sens normal du compte pour ça) : une
  // balance générale regroupe tous les comptes, charges et produits confondus, sans a priori sur leur
  // sens habituel.
  solde: number
}

// Balance des comptes (onglet Statistiques) — un compte par ligne, tous confondus (charge, produit,
// TVA, banque), avec son nombre d'écritures et ses totaux débit/crédit. Sert à repérer d'un coup d'œil
// un compte au solde anormal (une charge créditrice, par exemple) sans avoir à parcourir le journal
// ligne à ligne comme dans EcrituresTab. Le libellé est celui d'un compte que l'application tient
// elle-même (`libelleCompteTenu` : banque, TVA, tiers, dotations et amortissements), sinon celui de la
// catégorie associée à ce compte (compte_comptable), sinon celui de la balance reprise, sinon celui du plan
// comptable pour un compte de bilan choisi par le cabinet (ligne 26.7, `libelleDuPlanComptable`), sinon "—"
// (compte entré à la main sur une catégorie propre à un dossier, jamais recroisé ici avec son libellé).
//
// Les À-NOUVEAUX y entrent comme les écritures de l'exercice qu'ils ouvrent — l'appelant les filtre
// sur l'exercice affiché, comme il filtre le brouillon (voir lib/aNouveaux.ts) : la balance reprise de
// l'exercice repris, ou les soldes reportés d'un exercice qui suit un exercice validé
// (`ouvertureDeLExercice`, lib/reportDesSoldes.ts). Une balance de l'exercice qui les omettrait donnerait à
// la banque le solde de ses seuls mouvements, et aux comptes que l'application ne mouvemente jamais (une
// immobilisation, un emprunt) aucune ligne du tout. Toutes années confondues, seule la reprise y entre : les
// soldes reportés sont la somme de ce que la vue parcourt déjà, et les y ajouter compterait tout deux fois.
export function calculerBalance(
  ecritures: EcritureBrouillon[], categories: Categorie[], aNouveaux: readonly ANouveau[],
): LigneBalance[] {
  const libelleParCompte = new Map<string, string>()
  for (const c of categories) {
    if (c.compte_comptable) libelleParCompte.set(c.compte_comptable, c.libelle)
  }
  // Le nom qu'une balance reprise — ou le report d'un exercice validé (lib/reportDesSoldes.ts) — donne à un
  // compte que l'application ne nomme pas : sans lui, un emprunt, une immobilisation ou le capital individuel
  // s'afficheraient « — ».
  for (const a of aNouveaux) {
    if (a.libelle && !libelleParCompte.has(a.compte)) libelleParCompte.set(a.compte, a.libelle)
  }

  const lignesParCompte = new Map<string, { sens: EcritureBrouillon['sens']; montant: number }[]>()
  // Ajoutée en place, dans le même ordre (CHARGE-Q2, 30/11/2026) : recopier la liste à chaque ligne coûtait le carré des
  // lignes d'un compte — la banque en porte des milliers.
  for (const e of [...ecritures, ...aNouveaux]) {
    const lignes = lignesParCompte.get(e.compte)
    if (lignes) lignes.push(e)
    else lignesParCompte.set(e.compte, [e])
  }

  return [...lignesParCompte.entries()]
    .map(([compte, lignes]) => {
      const totalDebit = lignes.filter((l) => l.sens === 'debit').reduce((sum, l) => sum + l.montant, 0)
      const totalCredit = lignes.filter((l) => l.sens === 'credit').reduce((sum, l) => sum + l.montant, 0)
      return {
        compte,
        libelle: libelleCompteTenu(compte) ?? libelleParCompte.get(compte) ?? libelleDuPlanComptable(compte) ?? '—',
        nbEcritures: lignes.length,
        totalDebit,
        totalCredit,
        solde: totalDebit - totalCredit,
      }
    })
    .sort((a, b) => a.compte.localeCompare(b.compte))
}
