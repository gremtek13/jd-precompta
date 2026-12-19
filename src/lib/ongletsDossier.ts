// Liste et ordre des écrans d'un dossier — la SOURCE UNIQUE des deux navigations qui les montrent :
// la barre latérale sur ordinateur (components/BarreDossiers.tsx), et la barre d'onglets du dossier
// (components/DossierParcours.tsx), fixée en bas de l'écran sur mobile et affichée en haut du dossier
// quand la barre latérale est réduite. Deux listes recopiées divergeraient au premier écran ajouté, et
// c'est l'une des deux navigations qui perdrait l'écran sans que rien ne le signale.
//
// Sans icônes ni JSX : chaque navigation habille ces groupes à sa façon (DossierParcours porte une
// icône par destination, la barre latérale n'en met pas sur les écrans du dossier). Toute nouvelle vue
// de dossier s'ajoute ici — et à TABS_VALIDES dans DossierDetail.tsx pour être routable.

import { CAISSE_EXPORTEE } from './caisseDrapeau'
import { INVENTAIRE_EXPORTE } from './inventaireDrapeau'
import { ongletOuvert, TOUS_LES_MODULES, type ModuleOptionnel } from './modulesDuCabinet'
import type { ModeComptable } from './types'

export type DossierTab =
  | 'checklist'
  | 'documents'
  | 'pieces'
  | 'factures'
  | 'banque'
  | 'caisse'
  | 'ecritures'
  | 'statistiques'
  | 'bilan'
  | 'revision'
  | 'tva'
  | 'immobilisations'
  | 'cotisations'
  | 'inventaire'
  | 'cloture'
  | 'estimation'
  | 'financement'
  | 'supplements'
  | 'packs'
  | 'informations'
  | 'virements'
  | 'acces'

export interface EnfantParcours { id: DossierTab; label: string }

// Identifiants fermés plutôt qu'une chaîne libre : DossierParcours associe une icône à chacun, et un
// groupe ajouté sans la sienne doit échouer à la compilation plutôt que s'afficher sans icône.
export type IdGroupeParcours = 'checklist' | 'documents-groupe' | 'banque' | 'caisse' | 'comptabilite' | 'cabinet'

// Un groupe est soit une destination directe (cible renseignée, clic = navigation immédiate), soit un
// regroupement qui déroule ses enfants au clic. Remplace l'ancienne liste à plat de 13 destinations
// (8 "étapes" reliées par des traits + 5 "outils" séparés) — le doute constaté ("je me perds dans les
// onglets", voir audit ergonomie) venait moins du nombre réel de fonctions que du fait qu'elles étaient
// toutes visibles en même temps, sans hiérarchie. Ici, 5 boutons au premier niveau seulement ; les
// fonctions moins fréquentes (immobilisations, cotisations, clôture, estimation, réglages du cabinet)
// restent à un clic de plus plutôt que de saturer la barre.
//
// L'ancien visuel "étapes reliées par un trait" a été abandonné : il suggérait une progression
// séquentielle (comme un tunnel de commande) alors que ce n'en est pas une — les pièces et le
// rapprochement bancaire continuent d'arriver toute l'année, aucun onglet n'est jamais vraiment
// "terminé" avant la clôture.
export interface GroupeParcours {
  id: IdGroupeParcours
  label: string
  // Libellé court réservé à la barre de navigation mobile — en bas d'écran façon appli native
  // (navigation principale accessible au pouce), 5 colonnes étroites ne laissent la place que pour
  // un mot, jamais "Vue d'ensemble" ou "Comptabilité" en entier.
  labelCourt: string
  cible?: DossierTab
  enfants?: EnfantParcours[]
}

// LA LISTE DES ÉCRANS, SELON QUE LA CAISSE EST EN BASE (ligne 26.6, étape C4 ; `CAISSE_EXPORTEE`, lib/caisse.ts) ET QUE
// L'INVENTAIRE EST OFFERT (ligne 35, INV5 ; `INVENTAIRE_EXPORTE`, lib/inventaire.ts). Baissés, la liste est celle d'hier, au
// caractère près : aucun onglet neuf. Caisse levée, un onglet « Caisse » suit Banque, destination directe comme elle — la saisie
// des espèces se fait chaque semaine, comme le relevé, et ne se cache pas derrière un menu. Inventaire offert, un onglet
// « Inventaire » précède Clôture dans Comptabilité : l'inventaire se passe avant que l'exercice se valide, et la liste ne
// dépend pas du mode du dossier (seul un libellé en dépend, `libelleSelonLeMode`) — l'onglet, lui, ne se monte qu'en
// engagement (DossierDetail).
// Les états des drapeaux sont des paramètres OBLIGATOIRES plutôt que des constantes : les tests jouent chacun, et les
// navigations lisent la liste à chaque rendu.
//
// LES MODULES OUVERTS DU CABINET (conception 56, OPT3), troisième paramètre OBLIGATOIRE : un écran d'un module fermé n'est
// pas offert (`MODULE_DE_L_ONGLET`, lib/modulesDuCabinet.ts) ; un groupe dont il ne reste aucun écran disparaît. Tous les
// modules ouverts (`TOUS_LES_MODULES`, l'état du drapeau baissé), la liste est celle d'hier, au caractère près.
export function groupesDuParcours(
  caisseEnBase: boolean, inventaireOffert: boolean, modulesOuverts: readonly ModuleOptionnel[],
): GroupeParcours[] {
  const groupes = inventaireOffert ? avecLInventaire(GROUPES_SANS_CAISSE) : GROUPES_SANS_CAISSE
  const avecCaisse = caisseEnBase ? avecLaCaisse(groupes) : groupes
  return sousLesModules(avecCaisse, modulesOuverts)
}

// L'onglet Caisse, juste après Banque.
function avecLaCaisse(groupes: readonly GroupeParcours[]): GroupeParcours[] {
  const apresBanque = groupes.findIndex((g) => g.id === 'banque') + 1
  return [
    ...groupes.slice(0, apresBanque),
    { id: 'caisse', label: 'Caisse', labelCourt: 'Caisse', cible: 'caisse' },
    ...groupes.slice(apresBanque),
  ]
}

// Les écrans des modules fermés retirés, et un groupe vide avec eux. Un groupe dont tout est ouvert revient tel quel : tous
// les modules ouverts, la liste est celle d'hier, à l'égalité profonde près.
function sousLesModules(groupes: readonly GroupeParcours[], ouverts: readonly ModuleOptionnel[]): GroupeParcours[] {
  const restants: GroupeParcours[] = []
  for (const g of groupes) {
    if (g.cible) {
      if (ongletOuvert(g.cible, ouverts)) restants.push(g)
      continue
    }
    const enfants = (g.enfants ?? []).filter((e) => ongletOuvert(e.id, ouverts))
    if (enfants.length === 0) continue
    restants.push(enfants.length === (g.enfants ?? []).length ? g : { ...g, enfants })
  }
  return restants
}

// L'onglet Inventaire, juste avant Clôture, où l'exercice se valide.
function avecLInventaire(groupes: readonly GroupeParcours[]): GroupeParcours[] {
  return groupes.map((g) => {
    if (g.id !== 'comptabilite' || !g.enfants) return g
    const avantCloture = g.enfants.findIndex((e) => e.id === 'cloture')
    return {
      ...g,
      enfants: [...g.enfants.slice(0, avantCloture), { id: 'inventaire', label: 'Inventaire' }, ...g.enfants.slice(avantCloture)],
    }
  })
}

/** Les écrans qu'une adresse `/dossiers/:id/:tab` peut désigner, selon que la caisse est en base, l'inventaire offert, et
 *  les modules ouverts du cabinet. */
export function ongletsValides(
  caisseEnBase: boolean, inventaireOffert: boolean, modulesOuverts: readonly ModuleOptionnel[],
): DossierTab[] {
  return groupesDuParcours(caisseEnBase, inventaireOffert, modulesOuverts).flatMap((g) => [...(g.cible ? [g.cible] : []), ...(g.enfants ?? []).map((e) => e.id)])
}

const GROUPES_SANS_CAISSE: GroupeParcours[] = [
  { id: 'checklist', label: "Vue d'ensemble", labelCourt: 'Vue', cible: 'checklist' },
  {
    id: 'documents-groupe', label: 'Documents', labelCourt: 'Docs',
    // Libellés distingués suite à un audit comparatif (confusion "Pièces" vs "Documents" relevée) :
    // Justificatifs (factures/reçus d'achat ou de vente à ventiler comptablement), Documents
    // administratifs (archive sans ventilation — relevés, attestations...), Factures émises (la
    // facturation du dossier lui-même, jamais confondue avec les pièces reçues des tiers).
    enfants: [
      { id: 'pieces', label: 'Justificatifs' },
      { id: 'documents', label: 'Documents administratifs' },
      { id: 'factures', label: 'Factures émises' },
    ],
  },
  { id: 'banque', label: 'Banque', labelCourt: 'Banque', cible: 'banque' },
  {
    id: 'comptabilite', label: 'Comptabilité', labelCourt: 'Compta',
    enfants: [
      { id: 'ecritures', label: 'Écritures' },
      { id: 'statistiques', label: 'Balance des comptes' },
      // Le bilan de l'exercice (lib/bilan.ts), juste après la balance dont il range les soldes.
      { id: 'bilan', label: 'Bilan' },
      // La révision des soldes de bilan (ligne 41) : après le bilan dont elle justifie les comptes, avant Clôture où
      // l'exercice se valide.
      { id: 'revision', label: 'Révision' },
      { id: 'tva', label: 'TVA' },
      { id: 'immobilisations', label: 'Immobilisations' },
      { id: 'cotisations', label: 'Cotisations' },
      { id: 'cloture', label: 'Clôture' },
      { id: 'estimation', label: 'Estimation' },
      { id: 'financement', label: 'Financement' },
      { id: 'supplements', label: 'Suppléments' },
    ],
  },
  {
    id: 'cabinet', label: 'Cabinet', labelCourt: 'Cabinet',
    enfants: [
      { id: 'informations', label: 'Informations du dossier' },
      { id: 'acces', label: 'Accès client' },
      { id: 'virements', label: 'Virements' },
      { id: 'packs', label: 'Packs' },
    ],
  },
]

// Tous les modules ouverts : la liste des tests et des renvois qui nomment un écran sans l'offrir.
export const GROUPES_PARCOURS: GroupeParcours[] = groupesDuParcours(CAISSE_EXPORTEE, INVENTAIRE_EXPORTE, TOUS_LES_MODULES)

// Le libellé d'un écran du dossier, tel que les deux navigations l'affichent : un bouton qui mène à un écran
// le nomme comme la barre qu'on retrouvera en y arrivant.
export function libelleDeLOnglet(tab: DossierTab): string {
  // Les deux états du drapeau : un écran se nomme de même qu'il soit offert ou non.
  for (const groupe of groupesDuParcours(true, true, TOUS_LES_MODULES)) {
    if (groupe.cible === tab) return groupe.label
    const enfant = groupe.enfants?.find((e) => e.id === tab)
    if (enfant) return enfant.label
  }
  return tab
}

// LE LIBELLÉ D'UN ÉCRAN SELON LE MODE DU DOSSIER (LIB-Q4 (A), 04/12/2026). En comptabilité de trésorerie, l'écran Bilan titre
// « Situation de clôture au … » (BilanTab) : un BNC en trésorerie ne dresse pas de bilan, et la barre qui y mène le nomme comme
// l'écran. En engagement, « Bilan » ; et tant que le mode n'est pas lu (nul), « Bilan » aussi — le libellé d'hier, jamais un
// mode deviné. Seul le libellé change : l'écran reste `bilan`, son adresse `/dossiers/:id/bilan` aussi.
export const LIBELLES_EN_TRESORERIE: Readonly<Partial<Record<DossierTab, string>>> = { bilan: 'Situation de clôture' }

/** Le libellé qu'une navigation affiche pour l'écran `enfant`, selon le mode du dossier ouvert (nul tant qu'il n'est pas lu). */
export function libelleSelonLeMode(enfant: EnfantParcours, mode: ModeComptable | null): string {
  return (mode === 'tresorerie' ? LIBELLES_EN_TRESORERIE[enfant.id] : undefined) ?? enfant.label
}

/** Le nom d'un écran hors de la barre (le bouton « Retour », l'avis d'un onglet fermé par son module), selon le mode du dossier
 *  de cet écran — nul s'il n'est pas lu, ou lu pour un autre dossier : le libellé d'hier (`libelleDeLOnglet`). */
export function libelleDeLOngletSelonLeMode(tab: DossierTab, mode: ModeComptable | null): string {
  return (mode === 'tresorerie' ? LIBELLES_EN_TRESORERIE[tab] : undefined) ?? libelleDeLOnglet(tab)
}
