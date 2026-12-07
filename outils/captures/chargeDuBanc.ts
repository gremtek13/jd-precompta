// L'ANNÉE DE CHARGE DU BANC (levier `banc-charge`, 28/11/2026) — un dossier de plus, `d-charge`, à la taille d'une année RÉELLE de
// praticien (FICTIVE : « Fournisseur 17 », « Client 4 ») : 1 500 pièces, 3 000 mouvements sur deux comptes, 300 factures sources et
// leurs encaissements, 60 échéances de cotisation, une caisse tenue 250 jours, 100 journées de l'assurance maladie, 24 relevés
// contrôlés et le brouillon que les moteurs composent (environ 6 000 lignes). L'année est celle du banc de charge des calculs
// (src/test/anneeDeCharge.ts, tirée d'une graine fixe), servie ici pour mesurer le RENDU et l'INTERACTION dans un vrai navigateur
// (outils/captures/charge.mjs). Sans le levier, ce module n'est pas même chargé : toute visite d'avant reste à l'octet près.
//
// Sous le levier, le faux Supabase rend aussi ses lectures par pages de 1 000 lignes au plus, comme PostgREST (`max_rows`) :
// `lireTout` fait alors ses vraies pages, et un écran qui lirait sans paginer le montrerait (sa liste coupée à 1 000).
import {
  CATEGORIES, D, LECTURE_DES_COMPTES, genererAnnee,
} from '../../src/test/anneeDeCharge'

type Ligne = Record<string, unknown>

export const DOSSIER_DE_CHARGE = D

/** Les deux comptes bancaires du dossier de charge, tels que `comptes_bancaires` les rend. */
export const COMPTES_DE_CHARGE: Ligne[] = LECTURE_DES_COMPTES.etat === 'lus'
  ? LECTURE_DES_COMPTES.comptes.map((c) => ({ ...c, dossier_id: D, created_by: 'u1', created_at: '2026-01-01T09:00:00Z' }))
  : []

/**
 * Ajoute l'année de charge aux tables du banc. `client` : le compte du banc est le client du dossier de charge (« Ventes »,
 * « Banque »), et son seul accès — l'accueil ne propose pas de choisir une société.
 */
export function ajouterLAnneeDeCharge(tables: Record<string, Ligne[]>, client: boolean): void {
  const a = genererAnnee(1, false)
  const gabarit = (table: string, choisi: (l: Ligne) => boolean = () => true): Ligne => ({ ...((tables[table] ?? []).find(choisi) ?? {}) })
  const ajouter = (table: string, lignes: readonly object[]) => {
    tables[table] = [...(tables[table] ?? []), ...(lignes as Ligne[])]
  }

  // Le dossier : celui du cabinet infirmier (exonéré, en trésorerie), BASCULÉ dès le début de l'année — ses ventes sont ses factures.
  const dossier = gabarit('dossiers', (d) => d.id === 'd1')
  ajouter('dossiers', [{
    ...dossier, id: D, nom: 'Dossier de charge (année fictive)', code_email: 'dossier-de-charge-000000', archive: false,
    ventes_par_les_factures: true, ventes_par_les_factures_depuis: '2025-12-31T23:00:00+00:00', reprise_des_factures_le: null,
  }])
  ajouter('categories', CATEGORIES.map((c) => ({ ...c, dossier_id: D })))
  ajouter('pieces', a.pieces)
  ajouter('lignes_bancaires', a.lignes)
  ajouter('controles_releves_bancaires', a.controles)
  ajouter('cotisations_declarees', a.cotisations)
  ajouter('immobilisations', a.immobilisations)
  ajouter('operations_caisse', a.operations)
  ajouter('regles_affectation_bancaire', a.regles)
  ajouter('imports_assurance_maladie', a.importsAm)
  ajouter('paiements_assurance_maladie', a.paiementsAm)
  ajouter('paiements_assurance_maladie_mouvements', a.associationsAm)
  ajouter('imports_factures_assurance_maladie', a.importsFactureAm)
  ajouter('factures_assurance_maladie', a.facturesAm)
  ajouter('ecritures_libres', a.ecrituresLibres)
  ajouter('ecritures_brouillon', a.brouillon)

  // Les factures : la forme entière d'une facture validée du banc, sous les champs que l'année tire (numéro, date, client, TTC).
  const facture = gabarit('factures_emises', (f) => f.statut === 'validee' && f.type === 'facture')
  ajouter('factures_emises', a.factures.map((f) => ({
    ...facture, ...f, date_echeance: null, tiers_adresse: null, tiers_siret: null, tiers_siren: null, type_client: 'non_assujetti',
    montant_ht: f.montant_ttc, montant_tva: 0, superpdp_invoice_id: null, superpdp_dernier_statut: null, tiers_email: null,
    created_at: `${f.date_emission}T10:00:00Z`, validated_at: `${f.date_emission}T10:05:00Z`,
  })))
  const ligneDeFacture = gabarit('facture_lignes')
  ajouter('facture_lignes', a.lignesDeFacture.map((l, i) => ({
    ...ligneDeFacture, ...l, id: `fl-charge-${i}`, dossier_id: D, montant_ht: l.prix_unitaire_ht * l.quantite, montant_tva: 0,
    montant_ttc: l.prix_unitaire_ht * l.quantite,
  })))
  const encaissement = gabarit('encaissements_factures')
  ajouter('encaissements_factures', a.encaissements.map((e) => ({ ...encaissement, ...e })))
  ajouter('encaissements_factures_taux', a.parts)

  if (client) {
    // Le compte du banc n'est plus que le client du dossier de charge : ses autres accès s'effacent.
    tables.memberships = [
      ...(tables.memberships ?? []).filter((m) => m.user_id !== 'u1'),
      {
        id: 'm-u1-charge', user_id: 'u1', dossier_id: D, role: 'client', email: 'client@exemple.fr', droit_ventes: true,
        droit_banque: true, droit_caisse: false, droit_comptes: false, droit_dossier: true, created_at: '2026-01-05T09:00:00Z',
      },
    ]
  }
}
