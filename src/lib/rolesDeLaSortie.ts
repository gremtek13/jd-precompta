import type { DefinitionRoleComptable } from './planComptable'

// LE DRAPEAU DES ÉCRITURES DE LA SORTIE D'UNE IMMOBILISATION ET SES TROIS RÔLES (conception 63, § 8 ; SORTIE3). Un module sans
// import d'exécution : la lecture du plan (lib/planComptable.ts), le FEC (lib/fec.ts) et la piste d'audit (lib/pisteAudit.ts) le
// lisent sans tirer le moteur du registre, que `lib/ecrituresDeLaSortie.ts` importe (et redit ces trois noms).
//
// LE DRAPEAU BAISSÉ, RIEN NE CHANGE, À L'OCTET PRÈS : la lecture du plan ignore ces trois rôles, comme ceux du change hier ; une
// ligne du brouillon ne porte jamais `sortie_id` (la colonne n'est pas en base), et le FEC, la piste d'audit et `absenceFec`
// traitent une ligne qui la porterait comme hier — hors du fichier, sans justificatif. Il ne se lève qu'APRÈS la migration n° 30
// (`ecritures_des_sorties`, rangée dans l'export, supabase/schema/) : levé avant, chaque plan lu serait incomplet et aucun onglet ne
// se monterait. Il se lit à l'appel, jamais au chargement d'un module (`maintenantFige.test.ts`, la règle des drapeaux).

/** Le drapeau de la migration n° 30 (`ecritures_des_sorties`) : levé avec son application en production (07/12/2026), dans le
 *  commit qui la range dans l'export, avec la sauvegarde (la colonne `sortie_id`) et la jumelle de l'assistant. */
export const ECRITURES_DES_SORTIES_PREVUES: boolean = true

// LES TROIS RÔLES NEUFS du catalogue (`roles_comptables`), au plan de chaque dossier par défaut — tels que la migration les insère
// (ecrituresDeLaSortie.test.ts les confronte). Les racines suivent la numérotation du règlement ANC n° 2022-06 (657, 757, 462), seule.
export const ROLES_DE_LA_SORTIE = [
  { role: 'valeur_des_immobilisations_cedees', racines: ['657'], compteDefaut: '657000', libelleDefaut: 'Valeurs comptables des immobilisations incorporelles et corporelles cédées', prefixeAuxiliaireDefaut: null, ordre: 700 },
  { role: 'produits_des_cessions', racines: ['757'], compteDefaut: '757000', libelleDefaut: "Produits des cessions d'immobilisations incorporelles et corporelles", prefixeAuxiliaireDefaut: null, ordre: 710 },
  { role: 'creances_sur_cessions', racines: ['462'], compteDefaut: '462000', libelleDefaut: "Créances sur cessions d'immobilisations", prefixeAuxiliaireDefaut: null, ordre: 720 },
] as const satisfies readonly DefinitionRoleComptable[]

export type CleRoleDeLaSortie = (typeof ROLES_DE_LA_SORTIE)[number]['role']
