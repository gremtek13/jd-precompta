import { supabase } from './supabase'
import { messageErreur } from './messageErreur'
import { estUneCoupureDuReseau } from './coupureDuReseau'
import { motifDeLaLecture } from './motifAuClient'
import type { InformationsDossier, VehiculeType } from './types'
import { retenirLaVersionLue } from './versionLue'
import { colonnesRetenues } from './versionTenueParLaBase'

// Les informations déclaratives d'un dossier : véhicule, jours travaillés, avantages, notes.
//
// CE MODULE N'EXISTE PAS POUR DÉDUPLIQUER, MAIS POUR EMPÊCHER UN ÉCRASEMENT.
// Les deux écrans qui portent ce formulaire — InformationsTab (cabinet) et ClientInformations
// (client), jumeaux assumés — lisaient la ligne en `const { data } = …`, erreur jetée, puis la
// réenregistraient par un upsert portant TOUS les champs. Une lecture qui échoue laisse donc le
// formulaire sur ses valeurs INITIALES — véhicule « aucun », jours vide, avantages décochés, notes
// vide — et rien ne le dit : c'est exactement l'écran d'un dossier qui n'a jamais rien rempli.
// Le premier « Enregistrer » écrase alors ce qu'on n'a pas su lire.
//
// Ce que ça coûte n'est pas une ligne de moins mais une donnée FAUSSE : `vehicule_type` dit à la Vue
// d'ensemble quel justificatif demander (la facture d'achat d'un véhicule de société) ; `notes` est du
// texte libre que personne ne relit, donc que personne ne verra disparaître. Le forfait kilométrique
// et la case BJ de la 2035 ne le lisent PAS : ils viennent de la table `vehicules`, exercice par
// exercice (la carte « Véhicules et barème kilométrique », lib/cadre7.ts) — voir `PHRASE_DU_VEHICULE_DECLARE`.
//
// CE QUE LE CORRECTIF GARDE, ET CE QU'IL NE GARDE PAS — mesuré, pas supposé (21/09/2026) : un refus
// RLS rend ZÉRO LIGNE ET AUCUNE ERREUR (vérifié par impersonation d'un compte rattaché à rien sur
// la base réelle), donc il reste indiscernable d'un dossier neuf et AUCUN code ne peut l'attraper
// ici. Ce que lire l'erreur attrape, et qui suffisait à produire le dégât : session expirée (401),
// coupure réseau, 5xx, colonne renommée. Sur ceux-là l'écran refuse désormais d'enregistrer.

/**
 * Ce que le choix « Véhicule » des informations du client dit, et ce qu'il ne dit pas (18/12/2026). Deux sources parlent de
 * véhicule : ce choix, déclaratif et sans exercice, que seule la Vue d'ensemble lit ; et la table `vehicules`, par exercice, d'où
 * viennent le forfait kilométrique et la case BJ. « Aucun » ici à côté d'une voiture au barème en 2025 se contredisait à l'écran
 * (banc, dossier de démonstration) sans que rien ne dise laquelle comptait : la phrase le dit, et renvoie à la carte qui compte.
 */
export const PHRASE_DU_VEHICULE_DECLARE =
  'Ce choix sert seulement à la Vue d’ensemble, pour les justificatifs à demander. Les véhicules au barème, leurs kilomètres '
  + 'et la case BJ de la 2035 se tiennent exercice par exercice dans la carte « Véhicules et barème kilométrique », plus bas.'

/** Le dossier n'a encore aucune ligne d'informations : le formulaire montre ses valeurs de départ, jamais une réponse du client. */
export const INFORMATIONS_PAS_ENCORE_RENSEIGNEES =
  'Rien n’est encore renseigné pour ce dossier : le formulaire montre ses valeurs de départ.'

export interface LectureInformations {
  informations: InformationsDossier | null
  // Non nul = on ne SAIT PAS ce que porte le dossier. L'appelant doit alors refuser d'enregistrer,
  // pas afficher un formulaire vide : c'est la différence entre « rien à dire » et « on n'a pas lu ».
  erreur: string | null
}

export async function chargerInformationsDossier(dossierId: string): Promise<LectureInformations> {
  const { data, error } = await supabase
    .from('informations_dossier')
    .select('*')
    .eq('dossier_id', dossierId)
    .maybeSingle()
  if (error) {
    return {
      informations: null,
      // La phrase d'abord, le message de la base entre parenthèses (PRAT3-Q1) : au cabinet, il ne la remplace plus ; au
      // client, `ClientInformations` ne met ce motif que dans l'infobulle (PRAT-Q1).
      erreur: `${motifDeLaLecture("Les informations du dossier n'ont pas pu être lues", error)}.`,
    }
  }
  return { informations: data ?? null, erreur: null }
}

// Ce que le formulaire porte à l'écran, avant nettoyage. Les champs numériques et textuels arrivent
// en chaînes parce que ce sont des `<input>` : la conversion est faite ici, une fois, plutôt que
// recopiée dans les deux écrans (c'est là qu'elle divergerait).
export interface SaisieInformations {
  vehiculeType: VehiculeType
  vehiculeLibelle: string
  joursTravailles: string
  ticketsRestaurant: boolean
  chequesVacances: boolean
  notes: string
}

export function payloadInformations(dossierId: string, saisie: SaisieInformations) {
  return {
    dossier_id: dossierId,
    vehicule_type: saisie.vehiculeType,
    // Un libellé sans véhicule ne désigne rien : le champ est grisé à l'écran, mais un champ grisé
    // GARDE sa valeur (règle déjà payée sur la carte Véhicules), donc on la retire ici.
    vehicule_libelle: saisie.vehiculeType === 'aucun' ? null : (saisie.vehiculeLibelle.trim() || null),
    jours_travailles_an: saisie.joursTravailles ? parseInt(saisie.joursTravailles, 10) : null,
    tickets_restaurant: saisie.ticketsRestaurant,
    cheques_vacances: saisie.chequesVacances,
    notes: saisie.notes.trim() || null,
  }
}

/**
 * Les colonnes qu'une modification retient, avec la version que la base tient : celles du formulaire, sauf `notes` — un texte
 * libre sans borne, qui partirait dans l'adresse de la requête ; `updated_at`, tenue par la base, en dit le changement.
 */
export const COLONNES_RETENUES = [
  'vehicule_type', 'vehicule_libelle', 'jours_travailles_an', 'tickets_restaurant', 'cheques_vacances',
] as const

/** Ce que l'écran dit quand la ligne lue n'est plus celle de la base (ou que la base a écarté l'écriture). */
export const INFORMATIONS_CHANGEES_DEPUIS =
  'Les informations ont changé depuis leur lecture, ou la base a refusé de les écrire : rien n’est enregistré. '
  + 'Elles sont relues ; reprenez votre modification sur elles.'

/**
 * L'issue d'un enregistrement refusé : le message, `changee` quand l'appelant doit relire la ligne, et `coupee` — posé seulement
 * quand il est vrai — quand la réponse ne s'est pas rendue (connexion coupée) : la base a pu écrire, la ligne lue est périmée, et
 * l'appelant la relit sans toucher à la saisie (relecture adverse du 13/12/2026).
 */
export interface RefusDesInformations {
  message: string
  changee: boolean
  coupee?: true
}

// UNE MISE À JOUR QUI RETIENT LA LIGNE LUE, UNE INSERTION SINON (VERS-Q3 (A), branché le 30/11/2026 avec VERS-Q1 en
// production). L'upsert d'hier remplaçait la ligne sans la regarder : deux onglets ouverts, le second l'emportait sans un
// mot. La ligne lue (`lue`, celle que le formulaire affiche) se retient désormais — les colonnes du formulaire et
// `updated_at`, que la base tient (lib/versionTenueParLaBase.ts) : un justificatif coché depuis la Checklist la change aussi,
// et l'écriture se refuse plutôt que de l'ignorer. Aucune ligne rendue : « changé depuis, ou refusé », jamais un succès.
// Sans ligne lue, une insertion : une ligne créée entre-temps pour ce dossier la fait refuser par la contrainte unique.
// Les deux colonnes de justificatifs reçus ne figurent PAS dans le payload : elles se cochent depuis la Checklist.
// Rend `null` quand l'écriture passe, le refus sinon.
export async function enregistrerInformationsDossier(
  dossierId: string,
  saisie: SaisieInformations,
  lue: InformationsDossier | null,
): Promise<RefusDesInformations | null> {
  const payload = payloadInformations(dossierId, saisie)
  if (lue) {
    const { dossier_id: _dossier, ...modification } = payload
    const { data: ecrite, error } = await retenirLaVersionLue(
      supabase.from('informations_dossier').update(modification).eq('id', lue.id).eq('dossier_id', dossierId),
      lue as unknown as Record<string, unknown>,
      colonnesRetenues('informations_dossier', COLONNES_RETENUES),
    ).select('id').maybeSingle()
    if (error) return { message: messageErreur(error, "Les informations n'ont pas pu être enregistrées."), changee: false, ...laCoupure(error) }
    return ecrite ? null : { message: INFORMATIONS_CHANGEES_DEPUIS, changee: true }
  }
  const { error } = await supabase.from('informations_dossier').insert(payload)
  if (!error) return null
  // 23505 : une ligne a été créée pour ce dossier depuis la lecture (un autre onglet, l'autre espace).
  const doublon = typeof error === 'object' && error !== null && (error as { code?: unknown }).code === '23505'
  return doublon
    ? { message: INFORMATIONS_CHANGEES_DEPUIS, changee: true }
    : { message: messageErreur(error, "Les informations n'ont pas pu être enregistrées."), changee: false, ...laCoupure(error) }
}

// Lue sur l'erreur BRUTE, avant que `messageErreur` la traduise : la marque ne se déduit pas d'une phrase.
function laCoupure(erreur: unknown): { coupee?: true } {
  return estUneCoupureDuReseau(erreur) ? { coupee: true } : {}
}
