// LES DROITS D'UN ACCÈS CLIENT, PAR LIGNE ET PAR DOSSIER, À PART DE lib/droitsAcces.ts (19/12/2026). La session
// (AuthContext.tsx, OptionsDuCabinetContext.tsx) les lit au démarrage : l'importer de lib/droitsAcces.ts tirait dans le morceau
// d'entrée tout ce module et ce qu'il importe. lib/droitsAcces.ts les réexporte sous les mêmes noms : ses appelants, et les
// tests qui les forcent par `vi.mock` de ce module, restent valables ; seuls les fichiers du démarrage les importent d'ici
// (coqueSansModuleLourd.test.ts). Une feuille : aucun import.

export interface DroitsAcces {
  ventes: boolean
  banque: boolean
  caisse: boolean
  /** « Comptes » (étape C4b) : faux tant que la colonne n'est pas en base — aucune lecture ne la demande avant. */
  comptes: boolean
  /** « Achats », « Notes de frais », « Documents » (étape B1) : faux tant que leurs colonnes ne sont pas en base. */
  achats: boolean
  frais: boolean
  documents: boolean
  /** « Dossier » (B6b) : faux tant que sa colonne n'est pas lue — aucune lecture ne la demande sous le drapeau baissé. */
  dossier: boolean
}

export const AUCUN_DROIT: Readonly<DroitsAcces> = Object.freeze({
  ventes: false, banque: false, caisse: false, comptes: false, achats: false, frais: false, documents: false, dossier: false,
})

/** Une ligne de `memberships` telle qu'un écran la lit : les colonnes peuvent manquer (une lecture qui ne les a pas
 *  demandées, une ligne d'une sauvegarde d'avant la migration). */
export interface LigneDroits {
  droit_ventes?: unknown
  droit_banque?: unknown
  droit_caisse?: unknown
  droit_comptes?: unknown
  droit_achats?: unknown
  droit_frais?: unknown
  droit_documents?: unknown
  droit_dossier?: unknown
}

/**
 * Les droits d'une ligne. Seul `true` accorde : une colonne absente, nulle, ou d'un autre type (`'true'`, `1`) ne donne
 * RIEN — l'échec tombe du côté fermé, comme en base, où la colonne est non nulle et fausse par défaut.
 */
export function droitsDeLaLigne(ligne: LigneDroits | null | undefined): DroitsAcces {
  return {
    ventes: ligne?.droit_ventes === true, banque: ligne?.droit_banque === true, caisse: ligne?.droit_caisse === true,
    comptes: ligne?.droit_comptes === true, achats: ligne?.droit_achats === true, frais: ligne?.droit_frais === true,
    documents: ligne?.droit_documents === true, dossier: ligne?.droit_dossier === true,
  }
}

/**
 * Les droits d'un client par dossier, tirés des accès qu'AuthContext lit déjà. La base n'admet qu'un accès par personne et
 * par dossier (`unique (user_id, dossier_id)`) ; si deux lignes du même dossier arrivaient quand même, un droit ne vaudrait
 * que s'il est sur les DEUX — jamais l'union, qui accorderait ce qu'une ligne refuse.
 */
export function droitsParDossier(
  acces: readonly (LigneDroits & { dossier_id: string })[],
): Readonly<Record<string, DroitsAcces>> {
  const resultat: Record<string, DroitsAcces> = {}
  for (const ligne of acces) {
    const droits = droitsDeLaLigne(ligne)
    const deja = resultat[ligne.dossier_id]
    resultat[ligne.dossier_id] = deja
      ? {
        ventes: deja.ventes && droits.ventes, banque: deja.banque && droits.banque, caisse: deja.caisse && droits.caisse,
        comptes: deja.comptes && droits.comptes, achats: deja.achats && droits.achats, frais: deja.frais && droits.frais,
        documents: deja.documents && droits.documents, dossier: deja.dossier && droits.dossier,
      }
      : droits
  }
  return resultat
}

/** Les droits sur un dossier : aucun pour un dossier absent de la liste (pas d'accès, ou pas encore lu). */
export function droitsSur(droits: Readonly<Record<string, DroitsAcces>>, dossierId: string | null | undefined): DroitsAcces {
  if (!dossierId) return { ...AUCUN_DROIT }
  return droits[dossierId] ?? { ...AUCUN_DROIT }
}
