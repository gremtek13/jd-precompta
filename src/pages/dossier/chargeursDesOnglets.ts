import type { DossierTab } from '../../lib/ongletsDossier'

// LE MORCEAU DE L'ONGLET DEMANDÉ PART AVEC CELUI DE LA PAGE (07/12/2026). Depuis que les onglets se chargent à leur première visite
// (DossierDetail.tsx, `lazy`), ouvrir un dossier faisait deux allers-retours EN SÉRIE : le morceau de la page, puis seulement, quand
// elle se rendait, celui de l'onglet. Cette table est la SEULE source des imports des onglets : la page en fait ses `lazy`, et la
// route du dossier (App.tsx, `PrechargementDeLOnglet`) appelle, dès qu'elle est reconnue, l'import de l'onglet de l'adresse — le
// même appel, donc le même morceau, que le navigateur ne télécharge qu'une fois. `satisfies` ferme la table sur `DossierTab` :
// un onglet ajouté sans sa ligne ne compile pas.
export const CHARGEURS_DES_ONGLETS = {
  checklist: () => import('./ChecklistTab'),
  documents: () => import('./DocumentsTab'),
  pieces: () => import('./PiecesTab'),
  factures: () => import('./FacturesTab'),
  banque: () => import('./BanqueTab'),
  caisse: () => import('./CaisseTab'),
  ecritures: () => import('./EcrituresTab'),
  statistiques: () => import('./StatistiquesTab'),
  bilan: () => import('./BilanTab'),
  revision: () => import('./RevisionTab'),
  tva: () => import('./TvaTab'),
  immobilisations: () => import('./ImmobilisationsTab'),
  cotisations: () => import('./CotisationsTab'),
  inventaire: () => import('./InventaireTab'),
  cloture: () => import('./ClotureTab'),
  estimation: () => import('./EstimationTab'),
  financement: () => import('./FinancementTab'),
  supplements: () => import('./SupplementsTab'),
  packs: () => import('./PacksTab'),
  informations: () => import('./InformationsTab'),
  virements: () => import('./VirementsTab'),
  acces: () => import('./AccesTab'),
} satisfies Record<DossierTab, () => Promise<{ default: unknown }>>

// L'onglet que l'adresse demande, comme la page le lit avant d'avoir lu les modules du cabinet : un nom inconnu ou absent mène à
// la Vue d'ensemble. Un onglet d'un module fermé reste demandé ici (la page le remplacera par la Vue d'ensemble) : au pire un
// morceau de trop, jamais un de moins — et la page ne l'attend pas pour se rendre.
export function ongletDeLAdresse(parametre: string | undefined): DossierTab {
  return parametre !== undefined && Object.hasOwn(CHARGEURS_DES_ONGLETS, parametre) ? (parametre as DossierTab) : 'checklist'
}

// Demande le morceau d'UN onglet, sans l'attendre. Un échec se tait : la limite de la page (LimiteDuChargement) le dira au rendu
// de l'onglet, quand son `lazy` refera le même import ; ici, il ne doit ni lever ni laisser une promesse rejetée sans preneur.
export function prechargerLOngletDeLAdresse(parametre: string | undefined): void {
  CHARGEURS_DES_ONGLETS[ongletDeLAdresse(parametre)]().catch(() => undefined)
}
