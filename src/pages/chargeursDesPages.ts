import { prechargerLOngletDeLAdresse } from './dossier/chargeursDesOnglets'

// LE MORCEAU DE LA PREMIÈRE PAGE PART DÈS LE RÔLE LU (19/12/2026). Les écrans d'après la connexion se chargent à leur
// première visite (App.tsx, `lazy`) : leur morceau ne partait qu'au rendu des routes, APRÈS la lecture des modules du cabinet, le
// réseau muet pendant cet aller-retour vers la base. Il part désormais dès le rôle lu (App.tsx, `Gate`). Mesuré au banc (build de
// production, faux Supabase à 300 ms par lecture, iPhone émulé, 4G lente à 1,6 Mbit/s et 150 ms, processeur ×4, médianes de six
// essais alternés) : l'accueil du client et le tableau de bord du cabinet paraissent de 4 à 10 % plus tôt, sans un octet de plus.
// Un vrai iPhone ne l'a pas mesuré. Cette table est la SEULE source des imports des pages d'App.tsx : App en fait ses `lazy`, et
// le préchargement appelle le même import — le même morceau, que le navigateur ne télécharge qu'une fois. Un préchargement ne monte rien, n'écrit rien et ne décide d'aucune route : au pire un
// morceau de trop, jamais un écran de plus.
export const CHARGEURS_DES_PAGES = {
  SecuriteDuCompte: () => import('./SecuriteDuCompte'),
  LicencesDesComposants: () => import('./LicencesDesComposants'),
  DossiersList: () => import('./DossiersList'),
  DossierDetail: () => import('./DossierDetail'),
  ClientHome: () => import('./ClientHome'),
  ClientUpload: () => import('./ClientUpload'),
  ClientInformations: () => import('./ClientInformations'),
  ClientSimulation: () => import('./ClientSimulation'),
  ClientVentes: () => import('./ClientVentes'),
  ClientBanque: () => import('./ClientBanque'),
  ClientCaisse: () => import('./ClientCaisse'),
  ClientComptes: () => import('./ClientComptes'),
  ClientDocuments: () => import('./ClientDocuments'),
  ClientLettresDeMission: () => import('./ClientLettresDeMission'),
  ClientDemandes: () => import('./ClientDemandes'),
  ClientAchats: () => import('./ClientAchats'),
  ClientNotesDeFrais: () => import('./ClientNotesDeFrais'),
  ClientEcheancier: () => import('./ClientEcheancier'),
  ClientAnalyse: () => import('./ClientAnalyse'),
  ClientTresorerie: () => import('./ClientTresorerie'),
  SuperAdminPage: () => import('./SuperAdminPage'),
  EquipePage: () => import('./EquipePage'),
  CabinetBrandingPage: () => import('./CabinetBrandingPage'),
  RetourBanque: () => import('./RetourBanque'),
} satisfies Record<string, () => Promise<{ default: unknown }>>

export type PageChargee = keyof typeof CHARGEURS_DES_PAGES
/** L'espace d'un compte dont le rôle est lu (context/AuthContext.tsx, `Role`). */
export type EspaceDeLaPage = 'cabinet' | 'client'

// Les routes de chaque espace et la page qu'elles montent, comme App.tsx les déclare (chargeursDesPages.test.ts les confronte).
// `/securite` et `/licences-des-composants` sont aux deux espaces.
const PAGES_DU_CLIENT: Readonly<Record<string, PageChargee>> = {
  '/accueil': 'ClientHome',
  '/mes-pieces': 'ClientUpload',
  '/mes-informations': 'ClientInformations',
  '/ma-simulation': 'ClientSimulation',
  '/mon-echeancier': 'ClientEcheancier',
  '/mes-ventes': 'ClientVentes',
  '/ma-banque': 'ClientBanque',
  '/ma-caisse': 'ClientCaisse',
  '/mes-comptes': 'ClientComptes',
  '/mes-documents': 'ClientDocuments',
  '/mes-lettres-de-mission': 'ClientLettresDeMission',
  '/mes-demandes': 'ClientDemandes',
  '/mes-achats': 'ClientAchats',
  '/mes-notes-de-frais': 'ClientNotesDeFrais',
  '/mon-analyse': 'ClientAnalyse',
  '/ma-tresorerie': 'ClientTresorerie',
  '/securite': 'SecuriteDuCompte',
  '/licences-des-composants': 'LicencesDesComposants',
}

const PAGES_DU_CABINET: Readonly<Record<string, PageChargee>> = {
  '/dossiers': 'DossiersList',
  '/comptes-master': 'SuperAdminPage',
  '/equipe': 'EquipePage',
  '/apparence': 'CabinetBrandingPage',
  '/retour-banque': 'RetourBanque',
  '/securite': 'SecuriteDuCompte',
  '/licences-des-composants': 'LicencesDesComposants',
}

// Ce que monte la redirection `*` de chaque espace.
const PAGE_D_ARRIVEE: Readonly<Record<EspaceDeLaPage, PageChargee>> = { client: 'ClientHome', cabinet: 'DossiersList' }

const DOSSIER = /^\/dossiers\/[^/]+(?:\/([^/]+))?\/?$/

/** Le chemin du routeur dans un fragment d'adresse (`#/dossiers/d1/pieces?x=1` → `/dossiers/d1/pieces`) ; rien d'autre n'est lu. */
export function cheminDuFragment(fragment: string): string {
  const sansDiese = fragment.startsWith('#') ? fragment.slice(1) : fragment
  const chemin = sansDiese.split(/[?#]/)[0]
  return chemin.startsWith('/') ? chemin : `/${chemin}`
}

/** La page que monterait ce chemin dans cet espace, et l'onglet d'un dossier qu'il demande ; un chemin inconnu mène à l'arrivée. */
export function pageDeLAdresse(espace: EspaceDeLaPage, chemin: string): { page: PageChargee; onglet?: string } {
  if (espace === 'cabinet') {
    const dossier = DOSSIER.exec(chemin)
    if (dossier) return { page: 'DossierDetail', onglet: dossier[1] }
  }
  const table = espace === 'client' ? PAGES_DU_CLIENT : PAGES_DU_CABINET
  return { page: Object.hasOwn(table, chemin) ? table[chemin] : PAGE_D_ARRIVEE[espace] }
}

/** Demande le morceau de la page de ce chemin (et de l'onglet d'un dossier), sans l'attendre. Un échec se tait : la limite du
 *  chargement (LimiteDuChargement) le dira au rendu, quand le `lazy` refera le même import. */
export function prechargerLaPage(espace: EspaceDeLaPage, chemin: string): void {
  const { page, onglet } = pageDeLAdresse(espace, chemin)
  CHARGEURS_DES_PAGES[page]().catch(() => undefined)
  if (page === 'DossierDetail') prechargerLOngletDeLAdresse(onglet)
}
