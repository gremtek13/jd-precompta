import type { LigneDeFacture } from '../lib/encaissementsFactures'
import { AUCUNE_PIECE_CITEE } from '../lib/facturesSources'
import type { EncaissementVendu, PartVendue, VentesFacturees } from '../lib/ventesFacturees'
import type { RecettesFacturees } from '../lib/estimation'
import type { EcritureVenteFacturee, FactureDesVentesEcrites } from '../lib/ecrituresVentesFacturees'
import type { JustificatifsDesVentes } from '../lib/pisteAudit'
import type { FacturesSources } from '../lib/facturesSources'
import type { PartEncaissee } from '../lib/rattachement'

// LES VENTES FACTURÉES DES TESTS (ligne 28.6, chantier EC-Q3, étape VF3b1). Les moteurs reçoivent les ventes facturées en
// paramètre OBLIGATOIRE, sans valeur par défaut (lib/declaration2035.ts) : le code de production n'en fabrique aucune, et
// c'est ICI, hors de `src/lib`, que vit la valeur vide qu'un jeu d'essai sans facture source passe EXPLICITEMENT — un
// test qui la donne dit qu'il ne parle pas des ventes facturées, il ne l'oublie pas.
//
// Et de quoi en bâtir de vraies : les lignes de la base telles que la lecture les rend (lib/ventesFactureesLecture.ts),
// que les tests passent au module pur (`ventesFacturees`) plutôt que d'écrire ses parts à la main — une part écrite à la
// main ne prouverait rien de ce que le module rend. Données FICTIVES.

/**
 * Aucune écriture d'une vente facturée composée (étape VF4c2) : ce que le FEC reçoit d'un dossier qui n'a pas basculé, ou
 * d'un jeu d'essai qui ne parle pas des ventes facturées (lib/fec.ts, `numeroterFec`).
 */
export const SANS_ECRITURE_DE_VENTE: readonly EcritureVenteFacturee[] = []

/** Aucune vente facturée, ni preuve d'une facture : ce que la piste d'audit reçoit d'un jeu qui n'en parle pas (lib/pisteAudit.ts). */
export const SANS_VENTE_FACTUREE: JustificatifsDesVentes = {
  ecritures: [], factures: [], encaissements: [], exemplaires: [], transmissions: [], piecesCitees: AUCUNE_PIECE_CITEE,
}

/**
 * Aucune facture source (étape VF6a, lib/facturesSources.ts) : ce que le brouillon, ses contrôles, la Checklist et les
 * préalables de la validation reçoivent d'un jeu d'essai qui ne parle pas de l'exemplaire d'une facture source.
 */
export const SANS_FACTURE_SOURCE: FacturesSources = new Set<string>()

/** Aucune pièce exemplaire d'une facture source (`exemplairesDesSources`), pour `analyserEcritures`. */
export const SANS_EXEMPLAIRE: ReadonlySet<string> = new Set<string>()

/**
 * Aucun virement mixte (étape VF5h, lib/rattachement.ts) : ce que `paiementsDesPieces` reçoit d'un jeu d'essai dont aucun
 * encaissement d'une facture d'avant ne cite un mouvement classé par ses encaissements — l'écriture de référence d'un cas
 * qui ne parle pas des ventes facturées (étape VF9b, les gardes de la copie d'`agent-comptable`).
 */
export const SANS_VIREMENT_MIXTE: readonly PartEncaissee[] = []

/** Aucune facture source : ni part, ni exigibilité, ni document, ni écart, ni excédent. */
export function ventesFactureesVides(dossierId: string): VentesFacturees {
  return { piecesCitees: AUCUNE_PIECE_CITEE, dossierId, parts: [], exigibilites: [], documents: [], ecartees: [], excedents: [], sources: new Set<string>() }
}

/**
 * Les recettes facturées de l'estimation (lib/estimation.ts) d'un dossier sans facture source : COMPTÉES, et nulles — le
 * chemin du cabinet. À ne pas confondre avec « non comptées », l'état que choisit « Ma simulation » et que son écran dit.
 */
export function recettesFactureesVides(): RecettesFacturees {
  return { etat: 'comptees', parMois: new Map<string, number>(), sources: new Set<string>(), piecesCitees: AUCUNE_PIECE_CITEE }
}

/**
 * Une facture validée SOURCE de sa vente, de services, sans l'option pour les débits — à un PARTICULIER (sans SIRET) : son
 * nom ne s'écrit nulle part (FEC22-Q7, lib/libellesDesVentes.ts). Les moteurs n'en lisent pas le SIRET ; la composition des
 * écritures, si.
 */
export function factureVendue(o: Partial<FactureDesVentesEcrites> = {}): FactureDesVentesEcrites {
  return {
    id: 'f1', dossier_id: 'd1', statut: 'validee', type: 'facture', numero: 'F2025-0001', date_emission: '2025-11-10',
    tiers_nom: 'Client fictif', tiers_siret: null, facture_origine_id: null, source_de_la_vente: true, nature_operation: 'services',
    option_debits: false, date_prestation: null, ...o,
  }
}

/** Une ligne de facture : son hors taxe et son taux (un avoir la porte en quantité négative) ; sans remise, nulle comme la base la
 *  rend depuis `remises_des_lignes` (311). */
export function ligneVendue(factureId: string, ht: number, taux: number, ordre = 1): LigneDeFacture {
  return { facture_id: factureId, ordre, designation: 'Prestation fictive', quantite: 1, prix_unitaire_ht: ht, taux_tva: taux, remise_centimes: null }
}

/** Un encaissement du registre, et sa part au taux donné pour tout son montant. */
export function encaissementVendu(
  o: Partial<EncaissementVendu> & Pick<EncaissementVendu, 'id' | 'date_encaissement' | 'montant'>, taux = 20,
): { encaissement: EncaissementVendu; part: PartVendue } {
  const encaissement: EncaissementVendu = {
    dossier_id: 'd1', facture_id: 'f1', moyen: 'virement', ligne_bancaire_id: null, annule_id: null,
    cree_le: `${o.date_encaissement}T10:00:00Z`, retire_le: null, ...o,
  }
  return { encaissement, part: { encaissement_id: encaissement.id, dossier_id: encaissement.dossier_id, taux, montant: encaissement.montant } }
}
