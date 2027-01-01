import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { SANS_ACOMPTE } from '../lib/acomptesDesFactures'
import { TOUS_LES_MODULES } from '../lib/modulesDuCabinet'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import type { ReactNode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { etat, libererRetenues, libererTout, reinitialiser } from '../test/clientRetenu'
import { MENTIONS_VIDES, NON_BASCULE } from '../test/factures'
import { versionParametres } from '../test/parametresFacturation'
import type { Dossier, FactureEmise, Piece } from '../lib/types'
import type { ModeleComptable } from '../lib/engagement'
import { refusDeLaRegle } from '../lib/recuperationMotDePasse'
import { EmplacementPanneauDroit, FournisseurPanneauDroit } from '../components/PanneauDroit'
import { AnneeProvider } from '../context/AnneeContext'
import { ExercicesValidesProvider } from '../context/ExercicesValidesContext'
import Layout from '../components/Layout'
import ReceptionDesDossiers from '../components/ReceptionDesDossiers'
import CabinetBrandingPage from './CabinetBrandingPage'
import ModeleDuCabinetCarte from './ModeleDuCabinetCarte'
import { MODELE_DU_CABINET_PREVU } from '../lib/modeleDuCabinet'
import ClientHome from './ClientHome'
import ClientInformations from './ClientInformations'
import ClientSimulation from './ClientSimulation'
import ClientUpload from './ClientUpload'
import ClientVentes from './ClientVentes'
import ClientBanque from './ClientBanque'
import ClientCaisse from './ClientCaisse'
import ClientComptes from './ClientComptes'
import ClientDocuments from './ClientDocuments'
import ClientLettresDeMission from './ClientLettresDeMission'
import ClientDemandes from './ClientDemandes'
import ClientAchats from './ClientAchats'
import AchatDeLaPiece from './dossier/AchatDeLaPiece'
import ClientNotesDeFrais from './ClientNotesDeFrais'
import NotesDeFraisDuClient from './dossier/NotesDeFraisDuClient'
import DocumentsMisADisposition from './dossier/DocumentsMisADisposition'
import DemandesAuClient from './dossier/DemandesAuClient'
import SituationsPubliees from './dossier/SituationsPubliees'
import PrevisionsPubliees from './dossier/PrevisionsPubliees'
import ClientEcheancier from './ClientEcheancier'
import ClientAnalyse from './ClientAnalyse'
import ClientTresorerie from './ClientTresorerie'
import EcheancierAccueil from './EcheancierAccueil'
import AccueilVentesClient from './AccueilVentesClient'
import SoldeAccueil from './SoldeAccueil'
import DossierDetail from './DossierDetail'
import DossiersList from './DossiersList'
import EquipePage from './EquipePage'
import RetourBanque from './RetourBanque'
import SecuriteDuCompte from './SecuriteDuCompte'
import SuperAdminPage from './SuperAdminPage'
import OptionsDesCabinets from './OptionsDesCabinets'
import AccesTab from './dossier/AccesTab'
import { DOSSIER_DU_CABINET_PREVU } from '../lib/dossierDuCabinet'
import AssistantTab from './dossier/AssistantTab'
import BalanceCard from './dossier/BalanceCard'
import BanqueTab from './dossier/BanqueTab'
import CaisseTab from './dossier/CaisseTab'
import InventaireTab from './dossier/InventaireTab'
import BilanTab from './dossier/BilanTab'
import ChecklistTab from './dossier/ChecklistTab'
import ClotureTab from './dossier/ClotureTab'
import ConnexionBancaireCard from './dossier/ConnexionBancaireCard'
import ConnexionsClient from './dossier/ConnexionsClient'
import CotisationsTab from './dossier/CotisationsTab'
import DocumentsTab from './dossier/DocumentsTab'
import EcrituresTab from './dossier/EcrituresTab'
import EncaissementsFactureModal from './dossier/EncaissementsFactureModal'
import ReglementsSection from './dossier/ReglementsSection'
import ArticlesVue from './dossier/ArticlesVue'
import ContactsVue from './dossier/ContactsVue'
import DevisVue from './dossier/DevisVue'
import DevisSaisieModal from './dossier/DevisSaisieModal'
import { ligneDevisVide, saisieDuDevis } from '../lib/devis'
import AdresseReceptionModal from './dossier/AdresseReceptionModal'
import ParametresVue from './dossier/ParametresVue'
import LogoDesFactures from './dossier/LogoDesFactures'
import EncartFactureElectronique from './dossier/EncartFactureElectronique'
import CarteEspaceClient from './dossier/CarteEspaceClient'
import EreportingCard from './dossier/EreportingCard'
import EreportingModal from './dossier/EreportingModal'
import EstimationTab from './dossier/EstimationTab'
import FactureApercu from './dossier/FactureApercu'
import FactureAvoirModal from './dossier/FactureAvoirModal'
import FactureFormModal from './dossier/FactureFormModal'
import FacturesTab from './dossier/FacturesTab'
import FichePiece from './dossier/FichePiece'
import FicheHorsDeFrance, { type DonneesHorsDeFrance } from './dossier/FicheHorsDeFrance'
import FinancementTab from './dossier/FinancementTab'
import ImmobilisationsTab from './dossier/ImmobilisationsTab'
import InformationsTab from './dossier/InformationsTab'
import { PurgeDesConversationsDeLAssistant, PurgeDesEmpreintesAssuranceMaladie } from './dossier/PurgesDeMinimisation'
import PacksTab from './dossier/PacksTab'
import PiecesTab from './dossier/PiecesTab'
import PlateformeClientModal from './dossier/PlateformeClientModal'
import RevisionTab from './dossier/RevisionTab'
import StatistiquesTab from './dossier/StatistiquesTab'
import SourceDesVentesCard from './dossier/SourceDesVentesCard'
import SuperPdpModal from './dossier/SuperPdpModal'
import SupplementsTab from './dossier/SupplementsTab'
import TransmissionFactureModal from './dossier/TransmissionFactureModal'
import TvaTab from './dossier/TvaTab'
import VehiculesCard from './dossier/VehiculesCard'
import VirementsTab from './dossier/VirementsTab'
import VoletSocialCard from './dossier/VoletSocialCard'
import PiecesJointesEcartees from './dossier/PiecesJointesEcartees'
import { ACCES_EN_COURS } from '../lib/auteursVentes'
import { ceQueDitLaCaseAchatsSelon, ceQueDitLaCaseComptes, ceQueDitLaCaseFrais } from '../lib/droitsAcces'
import { ACHATS_REGLES_PAR_LE_RELEVE_PREVUS } from '../lib/achatsReglesParLeReleve'
import { ECARTS_ET_DECLARATIONS_VIDES } from '../test/ereportingDeLaPiece'
import { PLAN_PAR_DEFAUT } from '../lib/planComptable'
import { ROLES_DE_LA_BASE } from '../test/rolesDeLaBase'
import { LIBELLES_PAR_DEFAUT, PREFIXES_PAR_DEFAUT, modeleDeTest } from '../test/modeles'
import { TIERS_DES_PIECES_COMME_HIER } from '../lib/tiersDesPiecesEnSante'

// LE VIDE EST UNE AFFIRMATION, ET AUCUN ÉCRAN NE LA FAIT AVANT D'AVOIR LU (CLAUDE.md, « Lectures et écritures »).
//
// `ClientUpload` réclamait au client, au premier rendu, des relevés qu'il avait envoyés ; `AccesTab` disait « Aucun accès
// client pour ce dossier. » d'un dossier qui en a un ; la Banque comptait « 0 mouvement(s) non rapproché(s) (0,00 €) »,
// les Écritures « 0 écriture proposée », le Financement « 0,00 € » de mensualités, les Packs « Aucun pack généré » — chaque
// fois parce que la liste était vide FAUTE D'AVOIR ÉTÉ LUE. Corriger un écran ne protège pas le suivant : ce garde monte
// TOUS les écrans qui lisent la base sous un faux client qui ne rend rien (src/test/clientRetenu.ts), et relève le texte.
//
//  1. AVANT toute réponse, aucun texte ne dit le vide ni un compte : ni « aucun », ni « rien », ni un « 0 » ou « 0,00 € »
//     isolé — ni un tableau sans ligne, qui se lit de même sans un mot. Un squelette, « Chargement… », un titre, une
//     explication sont permis ; une phrase fixe qui contient l'un de ces mots est une exception nommée, avec sa raison et
//     son nombre d'occurrences — et le garde exige qu'elle soit vue.
//  2. Une fois les lectures revenues vides, puis refusées, l'écran ne reste pas en « Chargement… » : l'état d'attente
//     se lève sur un succès comme sur un refus (le bandeau ou le message d'erreur prend la place).
//  3. La liste des écrans part de TOUT : chaque fichier de `src/pages` et `src/components` qui importe le client
//     Supabase, ou un module de `src/lib` qui le fait, est monté ici ou écarté avec sa raison. Un écran ajouté demain sans
//     y figurer fait échouer ce garde.
//
// Ce que ce garde ne voit pas, et que les tests de chaque écran gardent : un état lu en partie (une table revenue, l'autre
// non), une relecture, un changement d'exercice ou de période écran ouvert (VoletSocialCard, PacksTab).
//
// Et sa sœur, plus bas (« aucun geste n'écrit avant que ses listes soient lues ») : les mêmes écrans, aucune réponse
// revenue, chaque geste offert tenté — une écriture qui part alors part sans rien avoir lu.

vi.mock('../lib/supabase', async () => ({ supabase: (await import('../test/clientRetenu')).supabase }))
// LE DRAPEAU DE LA CAISSE (`CAISSE_EXPORTEE`, lib/caisse.ts), que l'onglet Caisse (ligne 26.6, étape C4) suppose levé : il ne se
// monte et ne lit qu'avec la caisse en base. Baissé par défaut — chaque autre écran se joue ici comme hier, au caractère près —,
// levé le temps du montage de l'onglet Caisse seulement (`rendre` le lève, `afterEach` le baisse), par un accesseur que chaque
// lecteur du drapeau relit à chaque usage.
const caisseDuGarde = vi.hoisted(() => ({ levee: false }))
vi.mock('../lib/caisse', async (original) => {
  const vrai = await original<typeof import('../lib/caisse')>()
  return { ...vrai, get CAISSE_EXPORTEE() { return caisseDuGarde.levee } }
})
// La même valeur pour la feuille que lit la coque (lib/caisseDrapeau.ts, réexportée par lib/caisse.ts).
vi.mock('../lib/caisseDrapeau', async (original) => {
  const vrai = await original<typeof import('../lib/caisseDrapeau')>()
  return { ...vrai, get CAISSE_EXPORTEE() { return caisseDuGarde.levee } }
})
// LE DRAPEAU DE L'ONGLET INVENTAIRE (`INVENTAIRE_EXPORTE`, lib/inventaire.ts, ligne 35, INV5), baissé : l'onglet ne lit rien
// sans lui. Même patron que la caisse : levé le temps du montage de l'onglet Inventaire seulement, baissé par `afterEach`.
const inventaireGarde = vi.hoisted(() => ({ leve: false }))
vi.mock('../lib/inventaire', async (original) => {
  const vrai = await original<typeof import('../lib/inventaire')>()
  return { ...vrai, get INVENTAIRE_EXPORTE() { return inventaireGarde.leve } }
})
// La même valeur pour la feuille que lit la coque (lib/inventaireDrapeau.ts, réexportée par lib/inventaire.ts).
vi.mock('../lib/inventaireDrapeau', async (original) => {
  const vrai = await original<typeof import('../lib/inventaireDrapeau')>()
  return { ...vrai, get INVENTAIRE_EXPORTE() { return inventaireGarde.leve } }
})
// LE DRAPEAU DES DEVIS QUI CITENT UN CONTACT (`DEVIS_CITENT_UN_CONTACT`, lib/devis.ts), baissé : le formulaire d'un devis ne lit
// les contacts, et la vue « Clients » l'activité des contacts, que levé. Même patron que la caisse : levé le temps du montage
// des deux entrées qui le supposent, baissé par `afterEach`.
// LE DRAPEAU DES ACHATS DU CLIENT (`ACHATS_DU_CLIENT_PREVUS`, lib/achatsClient.ts), baissé : ses lectures ne lisent rien sans
// lui. Même patron : levé le temps du montage de « Mes achats » et de la section de la fiche (étape B5), baissé par `afterEach`.
const achatsGarde = vi.hoisted(() => ({ leve: false }))
vi.mock('../lib/achatsClient', async (original) => {
  const vrai = await original<typeof import('../lib/achatsClient')>()
  return { ...vrai, get ACHATS_DU_CLIENT_PREVUS() { return achatsGarde.leve } }
})
// LE DRAPEAU DES NOTES DE FRAIS (`NOTES_DE_FRAIS_PREVUES`, lib/notesDeFrais.ts), baissé : ses écrans ne lisent ni ne rendent
// rien sans lui. Même patron : levé le temps du montage de « Mes notes de frais » et de la section du cabinet (étape B8).
const notesDeFraisGarde = vi.hoisted(() => ({ leve: false }))
vi.mock('../lib/notesDeFrais', async (original) => {
  const vrai = await original<typeof import('../lib/notesDeFrais')>()
  return { ...vrai, get NOTES_DE_FRAIS_PREVUES() { return notesDeFraisGarde.leve } }
})
// La même valeur pour la feuille que lit la coque (lib/notesDeFraisDrapeau.ts, réexportée par lib/notesDeFrais.ts).
vi.mock('../lib/notesDeFraisDrapeau', async (original) => {
  const vrai = await original<typeof import('../lib/notesDeFraisDrapeau')>()
  return { ...vrai, get NOTES_DE_FRAIS_PREVUES() { return notesDeFraisGarde.leve } }
})
// LE DRAPEAU DE LA REPRISE QUI PROPOSE LE PLAN (`PLAN_DEPUIS_LA_BALANCE_PREVU`, lib/planDepuisLaBalance.ts, PC6), LEVÉ le
// 04/12/2026 : tout écran se monte dans cet état réel (la carte de la balance lit les catégories du dossier et le plan) ;
// l'état d'avant, la carte d'hier, reste éprouvé par son entrée, baissé le temps de son montage.
const planDepuisLaBalanceGarde = vi.hoisted(() => ({ leve: true }))
vi.mock('../lib/planDepuisLaBalance', async (original) => {
  const vrai = await original<typeof import('../lib/planDepuisLaBalance')>()
  return { ...vrai, get PLAN_DEPUIS_LA_BALANCE_PREVU() { return planDepuisLaBalanceGarde.leve } }
})
const devisContactGarde = vi.hoisted(() => ({ leve: false }))
vi.mock('../lib/devis', async (original) => {
  const vrai = await original<typeof import('../lib/devis')>()
  return { ...vrai, get DEVIS_CITENT_UN_CONTACT() { return devisContactGarde.leve } }
})
// pdf.js touche au navigateur dès l'import (`DOMMatrix`) : les deux modules qui le chargent sont doublés, comme dans les
// tests de la Banque et de la Clôture. Aucun n'est atteint au montage ; la lecture d'un relevé PDF l'est par le second
// garde, qui donne un fichier à chaque champ : elle rend deux opérations fictives, de quoi offrir l'import.
vi.mock('../lib/pdfText', () => ({
  extractPdfLignes: async () => [
    { texte: '01/09/2026 PRLV FICTIF -12,50', xFin: 0 },
    { texte: '02/09/2026 VIR FICTIF 100,00', xFin: 0 },
  ],
}))
vi.mock('../lib/remplir2035', () => ({
  remplir2035: () => { throw new Error('la génération de la 2035 ne doit pas être atteinte par ce garde') },
}))
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    session: { user: { id: 'u1', email: 'chef@cabinet-fictif.fr' }, access_token: 'jeton-fictif' },
    role: 'cabinet', dossierIds: ['d1'], mesSocietes: [{ id: 'd1', nom: 'Dossier fictif' }],
    dossierActifId: 'd1', setDossierActifId: () => {}, isSuperAdmin: true, estChef: true,
    monCabinetId: 'cab1', loading: false, signOut: async () => {},
    // Les deux cases sur le dossier monté (espace client, étape P7) : sans « Banque », « Ma simulation » ne demanderait
    // rien une fois la couverture du relevé en base, et ce garde la tiendrait pour aveugle.
    droitsParDossier: { d1: { ventes: true, banque: true } },
  }),
}))

// jsdom n'a pas `matchMedia`, que la coque lit (thème, largeur).
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (requete: string) => ({
    matches: false, media: requete, onchange: null, addListener() {}, removeListener() {},
    addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
  }),
})

// Typés sans `as` : le compilateur confronte chaque champ à la table.
function dossier(o: Partial<Dossier> = {}): Dossier {
  return {
    id: 'd1', nom: 'Dossier fictif', cabinet_id: 'cab1', siret: '12345678901234', contact_nom: null, contact_email: null,
    archive: false, created_at: '2026-01-05T09:00:00Z', updated_at: '2026-01-05T09:00:00Z', code_email: 'abc123', assujetti_tva: true,
    statut_tva: 'redevable', article_exoneration: null, numero_tva_attribue: false, tva_periodicite: 'trimestrielle',
    tva_sur_debits: false, mode_comptable: 'tresorerie', compte_notes_de_frais: '108000', code_naf: null, libelle_naf: null,
    adresse: null, ventes_par_les_factures: false, ventes_par_les_factures_depuis: null, reprise_des_factures_le: null, categorie_recettes_client: null, ...o,
  }
}

function facture(o: Partial<FactureEmise> = {}): FactureEmise {
  return {
    id: 'f1', dossier_id: 'd1', numero: 'F2026-0001', statut: 'validee', type: 'facture',
    facture_origine_id: null, date_emission: '2026-03-10', date_echeance: null,
    tiers_nom: 'CLINIQUE FICTIVE', tiers_adresse: null, tiers_siret: null,
    montant_ht: 1000, montant_tva: 200, montant_ttc: 1200, mentions_legales: null, notes: null,
    emetteur_nom: 'Cabinet fictif', emetteur_siret: '12345678901234', emetteur_adresse: null,
    superpdp_invoice_id: null, superpdp_dernier_statut: null, tiers_email: null,
    created_by: null, valide_par: null, created_at: '2026-03-10T09:00:00Z', validated_at: '2026-03-10T09:05:00Z', ...MENTIONS_VIDES, source_de_la_vente: false, acompte: false, date_versement_acompte: null, ...o,
  }
}

function piece(o: Partial<Piece> = {}): Piece {
  return {
    id: 'p1', dossier_id: 'd1', uploaded_by: null, source: 'upload',
    storage_path: 'd1/facture.pdf', nom_fichier: 'facture.pdf', storage_hash: null,
    date_piece: '2026-09-01', tiers: 'FOURNISSEUR FICTIF', montant_ht: null, montant_tva: null,
    montant_ttc: 120, devise: 'EUR', montant_devise: null, taux_change: null,
    conversion_source: null, categorie_id: null, sous_dossier_id: null, type_piece: 'achat',
    statut: 'a_valider', confiance: 'haute', superpdp_invoice_id: null, flux_hote: null, flux_id: null, lisible_path: null,
    identite_numero: null, identite_siren_vendeur: null, identite_date: null, identite_nature: null, facture_id: null, vente_hors_des_factures: false,
    created_at: '2026-09-10T09:00:00Z', updated_at: '2026-09-10T09:00:00Z', ...o,
  }
}

const TRESORERIE: ModeleComptable = { mode: 'tresorerie', compteNotesDeFrais: '108000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }
// Le dossier que la carte et la fenêtre de l'e-reporting reçoivent de l'onglet TVA (étape e5c) : un redevable fictif.
const DOSSIER_EREPORTING = {
  id: 'd1', siret: '12345678901234', statut_tva: 'redevable', article_exoneration: null, numero_tva_attribue: false,
  tva_periodicite: 'trimestrielle', tva_sur_debits: false,
} as const
const rien = () => {}
// Le dossier du logo des factures (étape A5c2a) : un identifiant à la forme de la base, puisque le chemin d'un logo commence par
// lui et qu'une version ne désigne un logo que sous cette forme (`logoDeLaVersion`). La version courante désigne un logo.
const DOSSIER_DU_LOGO = 'a5c00000-0000-4000-8000-0000000000d1'
const VERSION_AVEC_LOGO = versionParametres({
  dossier_id: DOSSIER_DU_LOGO, logo_chemin: `${DOSSIER_DU_LOGO}/logos/${'1'.repeat(64)}.png`, logo_sha256: '1'.repeat(64),
})
// La fiche « hors de France » d'une pièce reçoit les fiches du dossier de l'onglet des pièces (monté ici, qui les lit) :
// montée seule, elle les reçoit lues — un dossier sans fiche. Elle lit elle-même le texte de la pièce, que ce garde retient.
const FICHES_RECUES: DonneesHorsDeFrance = {
  lecture: { fiches: [], taux: [], motif: null }, relire: async () => {}, anneeFigeante: null, gelIncomplet: null, pieces: [],
  ...ECARTS_ET_DECLARATIONS_VIDES,
}

// Ce qu'un onglet reçoit de la page du dossier : le volet de droite, les exercices validés, l'exercice choisi.
function Dossier1({ children }: { children: ReactNode }) {
  return (
    <MemoryRouter>
      <FournisseurPanneauDroit>
        <ExercicesValidesProvider exercices={[]} relire={async () => {}}>
          <AnneeProvider defaut={2026}>{children}</AnneeProvider>
        </ExercicesValidesProvider>
        <EmplacementPanneauDroit />
      </FournisseurPanneauDroit>
    </MemoryRouter>
  )
}

interface Ecran {
  nom: string
  // Le fichier de l'écran, relatif à `src` : c'est par lui que la liste se confronte au dépôt.
  fichier: string
  rendre: () => ReactNode
}

const ECRANS: Ecran[] = [
  { nom: 'Layout', fichier: 'components/Layout.tsx', rendre: () => (
    <MemoryRouter initialEntries={['/dossiers']}>
      <Routes><Route element={<Layout />}><Route path="/dossiers" element={<p>contenu</p>} /></Route></Routes>
    </MemoryRouter>
  ) },
  { nom: 'ClientHome', fichier: 'pages/ClientHome.tsx', rendre: () => <MemoryRouter><ClientHome /></MemoryRouter> },
  // « Sécurité du compte » (ligne 51.5, étape C7) : les appareils lus au service d'authentification avant toute phrase sur eux.
  { nom: 'SecuriteDuCompte', fichier: 'pages/SecuriteDuCompte.tsx', rendre: () => <MemoryRouter><SecuriteDuCompte espace="cabinet" /></MemoryRouter> },
  { nom: 'ClientUpload', fichier: 'pages/ClientUpload.tsx', rendre: () => <MemoryRouter><ClientUpload /></MemoryRouter> },
  { nom: 'ClientInformations', fichier: 'pages/ClientInformations.tsx', rendre: () => <MemoryRouter><ClientInformations /></MemoryRouter> },
  { nom: 'ClientSimulation', fichier: 'pages/ClientSimulation.tsx', rendre: () => <MemoryRouter><ClientSimulation /></MemoryRouter> },
  // « Mes ventes » (espace client, étape P4a) : la société affichée et ses droits lus, puis l'onglet Factures en mode client.
  { nom: 'ClientVentes', fichier: 'pages/ClientVentes.tsx', rendre: () => <MemoryRouter><ClientVentes /></MemoryRouter> },
  // « Ma banque » (espace client, étape P9) : la case « Banque » relue à la base, le relevé, ses envois, son fil, les pièces.
  { nom: 'ClientBanque', fichier: 'pages/ClientBanque.tsx', rendre: () => <MemoryRouter><ClientBanque /></MemoryRouter> },
  // « Ma caisse » (ligne 26.6, étape C12a) : la case « Caisse » relue à la base, le dossier, ses opérations, sa caisse jour par jour.
  { nom: 'ClientCaisse', fichier: 'pages/ClientCaisse.tsx', rendre: () => <MemoryRouter><ClientCaisse /></MemoryRouter> },
  // « Mes comptes » (ligne 51.5, étape C4b) : la case « Comptes » relue à la base, les situations en cours lues en entier.
  { nom: 'ClientComptes', fichier: 'pages/ClientComptes.tsx', rendre: () => <MemoryRouter><ClientComptes /></MemoryRouter> },
  // Publier une situation (étape C4b), sous la situation intermédiaire : les situations du dossier et ses exercices validés.
  { nom: 'SituationsPubliees', fichier: 'pages/dossier/SituationsPubliees.tsx', rendre: () => (
    <SituationsPubliees
      dossierId="d1" arreteeAu="2025-06-30" assujettiTva={false} lectureDeLaSituation={null}
      calculer={(debut, fin) => ({ periodeDebut: debut, periodeFin: fin, totauxParPoste: [], ventesFactureesEcartees: [],
        fraisSansPoste: [], recettesDeCaisseSansPoste: [] })}
    />
  ) },
  // Publier la prévision de trésorerie (C8-Q2), sous le plan de trésorerie : les prévisions du dossier, lues en entier.
  { nom: 'PrevisionsPubliees', fichier: 'pages/dossier/PrevisionsPubliees.tsx', rendre: () => (
    <PrevisionsPubliees
      dossierId="d1" moisAffiches={[]} lectureDuPlan={null}
      entree={{ lignesBanque: [], ouverture: null, lignesDuRythme: [], nbMoisHistorique: 6, nbMoisProjection: 6, avecEspeces: false }}
    />
  ) },
  // « Mes documents » et « Mes demandes » (ligne 51.5, étape B3a) : la case « Documents » relue à la base avec les documents ;
  // les demandes, leurs réponses, leurs relances et les dépôts du client, lus en entier.
  { nom: 'ClientDocuments', fichier: 'pages/ClientDocuments.tsx', rendre: () => <MemoryRouter><ClientDocuments /></MemoryRouter> },
  { nom: 'ClientLettresDeMission', fichier: 'pages/ClientLettresDeMission.tsx', rendre: () => <MemoryRouter><ClientLettresDeMission /></MemoryRouter> },
  { nom: 'ClientDemandes', fichier: 'pages/ClientDemandes.tsx', rendre: () => <MemoryRouter><ClientDemandes /></MemoryRouter> },
  // « Mes achats » (ligne 51.5, étape B5) : la case « Achats » relue à la base avec les factures d'achat, leurs déclarations et
  // les vues du compte ; et, côté cabinet, la section de la fiche d'une pièce d'achat : son échéance, ses déclarations, les accès.
  { nom: 'ClientAchats', fichier: 'pages/ClientAchats.tsx', rendre: () => { achatsGarde.leve = true; return <MemoryRouter><ClientAchats /></MemoryRouter> } },
  { nom: 'AchatDeLaPiece', fichier: 'pages/dossier/AchatDeLaPiece.tsx', rendre: () => { achatsGarde.leve = true; return <AchatDeLaPiece dossierId="d1" pieceId="p1" nomFichier="facture.pdf" /> } },
  // « Mes notes de frais » (ligne 51.5, étape B8) : les cases « Notes de frais » et « Achats » relues à la base avec les notes et
  // les pièces que le compte a déposées ; et, côté cabinet, la section de l'onglet Justificatifs : les notes et leurs justificatifs.
  { nom: 'ClientNotesDeFrais', fichier: 'pages/ClientNotesDeFrais.tsx', rendre: () => { notesDeFraisGarde.leve = true; return <MemoryRouter><ClientNotesDeFrais /></MemoryRouter> } },
  { nom: 'NotesDeFraisDuClient', fichier: 'pages/dossier/NotesDeFraisDuClient.tsx', rendre: () => { notesDeFraisGarde.leve = true; return <NotesDeFraisDuClient dossierId="d1" mode="tresorerie" /> } },
  // Les sections du cabinet (étape B3a), sous l'onglet des documents administratifs : documents, ouvertures et accès ; demandes,
  // réponses, relances et dépôts cités.
  { nom: 'DocumentsMisADisposition', fichier: 'pages/dossier/DocumentsMisADisposition.tsx', rendre: () => <DocumentsMisADisposition dossierId="d1" /> },
  { nom: 'DemandesAuClient', fichier: 'pages/dossier/DemandesAuClient.tsx', rendre: () => <DemandesAuClient dossierId="d1" /> },
  // « Mon échéancier » (ligne 51.5, étape C1) : le dossier et ses échéances de cotisation, lus en entier ; et sa carte de
  // l'accueil, montée seule (l'accueil ne la monte qu'une fois ses propres lectures revenues).
  { nom: 'ClientEcheancier', fichier: 'pages/ClientEcheancier.tsx', rendre: () => <MemoryRouter><ClientEcheancier /></MemoryRouter> },
  // « Mon analyse » (étape B9a) : les cases relues à la base, puis les ventes, la provenance des lignes et les relevés contrôlés.
  { nom: 'ClientAnalyse', fichier: 'pages/ClientAnalyse.tsx', rendre: () => <MemoryRouter><ClientAnalyse /></MemoryRouter> },
  // « Ma trésorerie » (étape C8) : les cases relues à la base, puis les relevés contrôlés, l'échéancier et les ventes.
  { nom: 'ClientTresorerie', fichier: 'pages/ClientTresorerie.tsx', rendre: () => <MemoryRouter><ClientTresorerie /></MemoryRouter> },
  { nom: 'EcheancierAccueil', fichier: 'pages/EcheancierAccueil.tsx', rendre: () => (
    <MemoryRouter><div className="bento"><EcheancierAccueil dossierId="d1" /></div></MemoryRouter>
  ) },
  // Les tuiles « À encaisser » et « À déclarer » de l'accueil (étape P4b) et l'encart « Facture électronique » (étape A6b2), d'après
  // UNE lecture des ventes : montés seuls, l'accueil ne les monte qu'une fois ses propres lectures revenues.
  // Le solde du compte sur l'accueil (16/11/2026) : avant toute réponse, un squelette ; jamais « 0,00 € ».
  { nom: 'SoldeAccueil', fichier: 'pages/SoldeAccueil.tsx', rendre: () => (
    <MemoryRouter><div className="bento"><SoldeAccueil dossierId="d1" /></div></MemoryRouter>
  ) },
  { nom: 'AccueilVentesClient', fichier: 'pages/AccueilVentesClient.tsx', rendre: () => (
    <MemoryRouter><div className="bento"><AccueilVentesClient dossierId="d1" /></div></MemoryRouter>
  ) },
  // L'encart seul, aux deux espaces (étape A6b2) : l'état de la facture électronique, lu en base. Retenu, ni état ni ligne ;
  // revenu vide ou refusé, il dit sa lecture ratée au lieu de rester en « Chargement… ».
  { nom: 'EncartFactureElectronique (client)', fichier: 'pages/dossier/EncartFactureElectronique.tsx', rendre: () => (
    <MemoryRouter><div className="bento"><EncartFactureElectronique espace="client" dossierId="d1" attente={{ etat: 'en_cours' }} /></div></MemoryRouter>
  ) },
  { nom: 'EncartFactureElectronique (cabinet)', fichier: 'pages/dossier/EncartFactureElectronique.tsx', rendre: () => (
    <MemoryRouter><div className="bento"><EncartFactureElectronique espace="cabinet" dossierId="d1" onNavigate={rien} /></div></MemoryRouter>
  ) },
  // La carte du tableau de bord (FE-013) : l'état de chaque dossier, par la lecture de l'encart. Retenue, un squelette, ni état ni
  // décompte ; revenue vide ou refusée, la ligne dit « État illisible » et le décompte se tait.
  { nom: 'ReceptionDesDossiers', fichier: 'components/ReceptionDesDossiers.tsx', rendre: () => (
    <MemoryRouter><div className="bento"><ReceptionDesDossiers dossiers={[{ id: 'd1', nom: 'Dossier fictif' }]} dossiersDuCabinet={new Set()} cle="u1" /></div></MemoryRouter>
  ) },
  // La carte P10 seule (étape B9b) : le journal de l'espace client, reconstitué. Retenue, un squelette ; revenue vide, le compte
  // n'est dit que d'une lecture entière ; refusée, elle dit sa lecture incomplète au lieu de rester en « Chargement… ».
  { nom: 'CarteEspaceClient', fichier: 'pages/dossier/CarteEspaceClient.tsx', rendre: () => (
    <div className="bento"><CarteEspaceClient dossierId="d1" /></div>
  ) },
  { nom: 'DossiersList', fichier: 'pages/DossiersList.tsx', rendre: () => <Dossier1><DossiersList /></Dossier1> },
  { nom: 'DossierDetail', fichier: 'pages/DossierDetail.tsx', rendre: () => (
    <MemoryRouter initialEntries={['/dossiers/d1/checklist']}>
      <FournisseurPanneauDroit>
        <Routes><Route path="/dossiers/:id/:tab" element={<DossierDetail />} /></Routes>
        <EmplacementPanneauDroit />
      </FournisseurPanneauDroit>
    </MemoryRouter>
  ) },
  { nom: 'SuperAdminPage', fichier: 'pages/SuperAdminPage.tsx', rendre: () => <MemoryRouter><SuperAdminPage /></MemoryRouter> },
  // Les modules des cabinets (OPT4) : monté par SuperAdminPage le drapeau `OPTIONS_DES_CABINETS_PREVUES` levé seulement ; ici
  // monté seul, le parc et ses options lus en entier avant toute case, donc tout geste.
  { nom: 'OptionsDesCabinets', fichier: 'pages/OptionsDesCabinets.tsx', rendre: () => <OptionsDesCabinets relecture={0} /> },
  { nom: 'EquipePage', fichier: 'pages/EquipePage.tsx', rendre: () => <MemoryRouter><EquipePage /></MemoryRouter> },
  { nom: 'CabinetBrandingPage', fichier: 'pages/CabinetBrandingPage.tsx', rendre: () => <MemoryRouter><CabinetBrandingPage /></MemoryRouter> },
  // Le modèle de plan du cabinet (PC5) : le modèle et les catégories communes lus en entier avant tout champ, donc tout geste.
  { nom: 'ModeleDuCabinetCarte', fichier: 'pages/ModeleDuCabinetCarte.tsx', rendre: () => <MemoryRouter><ModeleDuCabinetCarte cabinetId="c1" /></MemoryRouter> },
  { nom: 'RetourBanque', fichier: 'pages/RetourBanque.tsx', rendre: () => (
    <MemoryRouter initialEntries={['/retour-banque?code=code-fictif&state=etat-fictif']}><RetourBanque /></MemoryRouter>
  ) },
  // L'onglet Accès dans son état réel depuis le 03/12/2026 (B1, B2, B4 et B7 en production) : les drapeaux des achats et des
  // notes de frais levés le temps du montage, ce que leurs cases ouvrent dit par des phrases fixes (plus bas).
  { nom: 'AccesTab', fichier: 'pages/dossier/AccesTab.tsx', rendre: () => {
    achatsGarde.leve = true
    notesDeFraisGarde.leve = true
    return <Dossier1><AccesTab dossierId="d1" dossierNom="Dossier fictif" codeEmail="abc123" versionDuDossier="v1" onNatureUpdated={() => {}} onDossierARelire={() => {}} /></Dossier1>
  } },
  { nom: 'AssistantTab', fichier: 'pages/dossier/AssistantTab.tsx', rendre: () => <Dossier1><AssistantTab dossierId="d1" dossierNom="Dossier fictif" onFermer={rien} nomDuVolet="assistant" /></Dossier1> },
  // La carte d'hier (le drapeau de PC6 baissé), éprouvée tant que son code existe.
  { nom: 'BalanceCard (la reprise d’hier)', fichier: 'pages/dossier/BalanceCard.tsx', rendre: () => {
    planDepuisLaBalanceGarde.leve = false
    return <Dossier1><BalanceCard dossierId="d1" planLu={TRESORERIE} onPlanRelu={rien} premiereAnneeTenue={null} /></Dossier1>
  } },
  // La reprise qui propose le plan (PC6, levé le 04/12/2026) : les catégories du dossier et les rôles hors de la lecture du
  // plan lus en entier avant toute proposition, donc tout geste.
  { nom: 'BalanceCard', fichier: 'pages/dossier/BalanceCard.tsx', rendre: () => <Dossier1><BalanceCard dossierId="d1" planLu={TRESORERIE} onPlanRelu={rien} premiereAnneeTenue={null} /></Dossier1> },
  // L'onglet Caisse (étape C4), la caisse en base : sa lecture entière (les opérations, la reprise, les mouvements classés, les
  // catégories) est retenue, il attend, et n'offre ni formulaire, ni total, ni geste ; revenue vide ou refusée, l'attente se lève.
  { nom: 'CaisseTab', fichier: 'pages/dossier/CaisseTab.tsx', rendre: () => {
    caisseDuGarde.levee = true
    return <Dossier1><CaisseTab dossierId="d1" modele={TRESORERIE} assujettiTva ventesParLesFactures={false} onNavigate={rien} /></Dossier1>
  } },
  // Basculé : il lit aussi les factures sources et leurs encaissements, d'où viennent les espèces des factures d'un jour.
  { nom: 'CaisseTab (basculé)', fichier: 'pages/dossier/CaisseTab.tsx', rendre: () => {
    caisseDuGarde.levee = true
    return <Dossier1><CaisseTab dossierId="d1" modele={TRESORERIE} assujettiTva ventesParLesFactures onNavigate={rien} /></Dossier1>
  } },
  // L'onglet Inventaire (ligne 35, INV5), en engagement : ses quatre lectures entières (régularisations, provisions, déclarations,
  // écritures citées), le plan et l'ouverture du dossier sont retenus, il attend, et n'offre ni formulaire, ni total, ni geste ;
  // revenues vides ou refusées, l'attente se lève.
  { nom: 'InventaireTab', fichier: 'pages/dossier/InventaireTab.tsx', rendre: () => {
    inventaireGarde.leve = true
    return <Dossier1><InventaireTab dossierId="d1" dossierNom="Dossier fictif" modele={{ mode: 'engagement', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }} assujettiTva /></Dossier1>
  } },
  { nom: 'BanqueTab', fichier: 'pages/dossier/BanqueTab.tsx', rendre: () => <Dossier1><BanqueTab dossierId="d1" modele={TRESORERIE} assujettiTva={false} ventesParLesFactures={false} statutTva="redevable" codeNaf="86.90D" /></Dossier1> },
  // Basculé (ligne 28.65, étape VF5a1) : l'onglet lit aussi les ventes facturées, et ne dit ni n'offre rien avant elles.
  { nom: 'BanqueTab (basculé)', fichier: 'pages/dossier/BanqueTab.tsx', rendre: () => <Dossier1><BanqueTab dossierId="d1" modele={TRESORERIE} assujettiTva={false} ventesParLesFactures statutTva="redevable" codeNaf="86.90D" /></Dossier1> },
  { nom: 'BilanTab (trésorerie)', fichier: 'pages/dossier/BilanTab.tsx', rendre: () => (
    <Dossier1><BilanTab dossierId="d1" modele={TRESORERIE} onNavigate={rien} /></Dossier1>
  ) },
  { nom: 'BilanTab (engagement)', fichier: 'pages/dossier/BilanTab.tsx', rendre: () => (
    <Dossier1><BilanTab dossierId="d1" modele={{ mode: 'engagement', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }} onNavigate={rien} /></Dossier1>
  ) },
  { nom: 'ChecklistTab', fichier: 'pages/dossier/ChecklistTab.tsx', rendre: () => (
    <Dossier1><ChecklistTab premiereAnneeTenueLue={undefined} premiereAnneeTenue={null} codeNaf={null} ventesParLesFactures={false} dossierId="d1" assujettiTva={false} periodiciteTva="trimestrielle" statutTva={null} modele={TRESORERIE} onNavigate={rien} /></Dossier1>
  ) },
  // Étape VF5f : basculée, la Vue d'ensemble lit aussi les ventes facturées — rien ne s'affirme avant leur retour non plus.
  { nom: 'ChecklistTab (basculé)', fichier: 'pages/dossier/ChecklistTab.tsx', rendre: () => (
    <Dossier1><ChecklistTab premiereAnneeTenueLue={undefined} premiereAnneeTenue={null} codeNaf={null} ventesParLesFactures dossierId="d1" assujettiTva={false} periodiciteTva="trimestrielle" statutTva={null} modele={TRESORERIE} onNavigate={rien} /></Dossier1>
  ) },
  { nom: 'ClotureTab', fichier: 'pages/dossier/ClotureTab.tsx', rendre: () => (
    <Dossier1><ClotureTab codeNaf={null} statutTva={null} dossierId="d1" assujettiTva={false} periodiciteTva="trimestrielle" ventesParLesFactures={false} modele={TRESORERIE} onNavigate={rien} /></Dossier1>
  ) },
  // Étape VF7c : basculé, Clôture compose les ventes facturées pour la validation — ni préalable ni geste avant leur retour.
  { nom: 'ClotureTab (basculé)', fichier: 'pages/dossier/ClotureTab.tsx', rendre: () => (
    <Dossier1><ClotureTab codeNaf={null} statutTva={null} dossierId="d1" assujettiTva={false} periodiciteTva="trimestrielle" ventesParLesFactures modele={TRESORERIE} onNavigate={rien} /></Dossier1>
  ) },
  { nom: 'ConnexionBancaireCard', fichier: 'pages/dossier/ConnexionBancaireCard.tsx', rendre: () => (
    <Dossier1><ConnexionBancaireCard dossierId="d1" lignes={[]} regles={[]} suspension={null} lectureEnCours={false} frontiere={null} lectureDesComptes={{ etat: 'lus', comptes: [] }} controlesReleves={[]} onImported={rien} /></Dossier1>
  ) },
  { nom: 'CotisationsTab', fichier: 'pages/dossier/CotisationsTab.tsx', rendre: () => <Dossier1><CotisationsTab dossierId="d1" modele={{ mode: 'tresorerie', compteNotesDeFrais: '455000', plan: PLAN_PAR_DEFAUT, libelles: LIBELLES_PAR_DEFAUT, prefixes: PREFIXES_PAR_DEFAUT }} exerciceReclame={2026} /></Dossier1> },
  { nom: 'DocumentsTab', fichier: 'pages/dossier/DocumentsTab.tsx', rendre: () => <Dossier1><DocumentsTab dossierId="d1" /></Dossier1> },
  { nom: 'EcrituresTab', fichier: 'pages/dossier/EcrituresTab.tsx', rendre: () => (
    <Dossier1><EcrituresTab codeNaf={null} periodiciteTva="trimestrielle" dossierId="d1" dossierNom="Dossier fictif" dossierSiret={null} assujettiTva={false} modele={TRESORERIE} ventesParLesFactures={false} onModeleUpdated={rien} versionDuDossier="2026-11-29T08:00:00Z" onDossierARelire={rien} /></Dossier1>
  ) },
  // Un dossier qui a BASCULÉ (étape VF4c1) : l'onglet lit aussi ses ventes facturées, et la section qui les écrit n'offre
  // aucun geste avant que le brouillon et elles soient revenus en entier.
  { nom: 'EcrituresTab (ventes facturées)', fichier: 'pages/dossier/EcrituresTab.tsx', rendre: () => (
    <Dossier1><EcrituresTab codeNaf={null} periodiciteTva="trimestrielle" dossierId="d1" dossierNom="Dossier fictif" dossierSiret={null} assujettiTva={false} modele={TRESORERIE} ventesParLesFactures onModeleUpdated={rien} versionDuDossier="2026-11-29T08:00:00Z" onDossierARelire={rien} /></Dossier1>
  ) },
  { nom: 'EncaissementsFactureModal', fichier: 'pages/dossier/EncaissementsFactureModal.tsx', rendre: () => (
    <Dossier1><EncaissementsFactureModal espace="cabinet" acces={ACCES_EN_COURS} compteCaisse="530000" dossierId="d1" facture={facture()} mouvementImpose={null} contrePassationImposee={null} statutTva="redevable" onClose={rien} onUpdated={rien} /></Dossier1>
  ) },
  // Ouverte par la fiche d'un crédit de l'onglet Banque, sur une facture source et un mouvement IMPOSÉ (étape VF5c) : la saisie
  // part de ce mouvement, qu'elle ne connaît qu'une fois le relevé lu ; rien ne se dit ni ne part avant.
  { nom: 'EncaissementsFactureModal (mouvement imposé)', fichier: 'pages/dossier/EncaissementsFactureModal.tsx', rendre: () => (
    <Dossier1><EncaissementsFactureModal espace="cabinet" acces={ACCES_EN_COURS} compteCaisse="530000" dossierId="d1" facture={facture({ source_de_la_vente: true })} mouvementImpose="m1" contrePassationImposee={null} statutTva="redevable" onClose={rien} onUpdated={rien} /></Dossier1>
  ) },
  // Ouverte par la fiche d'un débit de l'onglet Banque, sur la contre-passation IMPOSÉE d'un encaissement et son débit
  // (étape VF5d) : l'étape ne s'ouvre, sa date ne se propose et rien ne part qu'une fois tout lu.
  { nom: 'EncaissementsFactureModal (contre-passation imposée)', fichier: 'pages/dossier/EncaissementsFactureModal.tsx', rendre: () => (
    <Dossier1><EncaissementsFactureModal espace="cabinet" acces={ACCES_EN_COURS} compteCaisse="530000" dossierId="d1" facture={facture({ source_de_la_vente: true })} mouvementImpose={null} contrePassationImposee={{ encaissementId: 'e1', ligneBancaireId: 'm1' }} statutTva="redevable" onClose={rien} onUpdated={rien} /></Dossier1>
  ) },
  // Une facture SOURCE de sa vente, dans l'espace du client « Ventes » et « Banque » (étape VF5b) : la fenêtre y lit les
  // factures du dossier, les lignes des avoirs et ce qui classe les mouvements, pas les exercices validés ; rien avant elles.
  { nom: 'EncaissementsFactureModal (client, facture source)', fichier: 'pages/dossier/EncaissementsFactureModal.tsx', rendre: () => (
    <Dossier1><EncaissementsFactureModal espace="client" banque dossierId="d1" facture={facture({ source_de_la_vente: true })} mouvementImpose={null} contrePassationImposee={null} statutTva="redevable" onClose={rien} onUpdated={rien} /></Dossier1>
  ) },
  // La carte de l'e-reporting de l'onglet TVA (étape e5c) : elle lit les régimes, et ouvre la fenêtre sur un clic.
  { nom: 'EreportingCard', fichier: 'pages/dossier/EreportingCard.tsx', rendre: () => (
    <Dossier1><EreportingCard dossierId="d1" dossier={DOSSIER_EREPORTING} /></Dossier1>
  ) },
  { nom: 'EreportingModal', fichier: 'pages/dossier/EreportingModal.tsx', rendre: () => (
    <Dossier1><EreportingModal dossierId="d1" dossier={DOSSIER_EREPORTING} onClose={rien} onUpdated={rien} /></Dossier1>
  ) },
  { nom: 'EstimationTab', fichier: 'pages/dossier/EstimationTab.tsx', rendre: () => <Dossier1><EstimationTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d1" assujettiTva={false} modeComptable="tresorerie" /></Dossier1> },
  // Basculé (étape VF8g) : il lit aussi les sources des écritures de ses ventes facturées, d'où le détail par poste tire les
  // frais d'un mouvement d'encaissements — retenues avec le reste, elles ne laissent rien affirmer ni écrire.
  { nom: 'EstimationTab (basculé)', fichier: 'pages/dossier/EstimationTab.tsx', rendre: () => <Dossier1><EstimationTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={true} dossierId="d1" assujettiTva={false} modeComptable="tresorerie" /></Dossier1> },
  { nom: 'FactureApercu', fichier: 'pages/dossier/FactureApercu.tsx', rendre: () => (
    <Dossier1><FactureApercu espace="cabinet" facture={facture()} dossier={{ statut_tva: 'redevable', article_exoneration: null, numero_tva_attribue: false }} onClose={rien} /></Dossier1>
  ) },
  // Le nom du cabinet que la validation du cabinet fige (P4) n'est pas revenu non plus : `mandataire={null}`, comme toute lecture ici.
  { nom: 'FactureAvoirModal', fichier: 'pages/dossier/FactureAvoirModal.tsx', rendre: () => (
    <Dossier1><FactureAvoirModal acompte={SANS_ACOMPTE} modelesDeNumerotation={null} facturesDeLaSerie={[]} reglageDesVentes={NON_BASCULE} espace="cabinet" mandataire={null} missionsDuDossier={null} dossierId="d1" factureOrigine={facture()} credite={null} onClose={rien} onCreated={rien} /></Dossier1>
  ) },
  { nom: 'FactureFormModal', fichier: 'pages/dossier/FactureFormModal.tsx', rendre: () => (
    <Dossier1>
      <FactureFormModal acompte={SANS_ACOMPTE} modelesDeNumerotation={null} facturesDeLaSerie={[]} reglageDesVentes={NON_BASCULE} espace="cabinet"
        dossierId="d1" dossierNom="Dossier fictif" dossierSiret={null} dossierAdresse={null} statutTva="redevable"
        articleExoneration={null} numeroTvaAttribue={false} tvaSurDebits={false} facture={facture({ statut: 'brouillon', numero: null })}
        onAdresseUpdated={rien} mandataire={null} missionsDuDossier={null} onClose={rien} onSaved={rien}
      />
    </Dossier1>
  ) },
  // Le même formulaire dans l'espace du client « Ventes » (étape A2b : un article dans la facture, lu EN ENTIER à l'ouverture).
  { nom: 'FactureFormModal (client)', fichier: 'pages/dossier/FactureFormModal.tsx', rendre: () => (
    <Dossier1>
      <FactureFormModal acompte={SANS_ACOMPTE} modelesDeNumerotation={null} facturesDeLaSerie={[]} reglageDesVentes={NON_BASCULE} espace="client"
        dossierId="d1" dossierNom="Dossier fictif" dossierSiret={null} dossierAdresse={null} statutTva="redevable"
        articleExoneration={null} numeroTvaAttribue={false} tvaSurDebits={false} facture={facture({ statut: 'brouillon', numero: null })}
        onClose={rien} onSaved={rien}
      />
    </Dossier1>
  ) },
  { nom: 'FacturesTab', fichier: 'pages/dossier/FacturesTab.tsx', rendre: () => (
    <Dossier1>
      <FacturesTab reglageDesVentes={NON_BASCULE} espace="cabinet" compteCaisse="530000"
        dossierId="d1" dossierNom="Dossier fictif" dossierSiret={null} dossierAdresse={null} statutTva="redevable"
        articleExoneration={null} numeroTvaAttribue={false} tvaSurDebits={false} onAdresseUpdated={rien}
      />
    </Dossier1>
  ) },
  { nom: 'FichePiece', fichier: 'pages/dossier/FichePiece.tsx', rendre: () => (
    <Dossier1>
      <FichePiece santeDuDossier={TIERS_DES_PIECES_COMME_HIER}
        dossierId="d1" categories={[]} sousDossiers={[]} tiersCategories={[]} tiersCategoriesCabinet={[]} tiersConnus={[]}
        piece={piece()} commentaires={[]} onClose={rien} onSaved={rien} onCommentaireAjoute={rien} onCommentaireSupprime={rien}
        horsDeFrance={FICHES_RECUES}
      />
    </Dossier1>
  ) },
  // L'exemplaire d'une facture dans la fiche d'une pièce de VENTE (étape VF1b), les factures émises du dossier lues en partie :
  // désigner ou défaire ne s'offre pas, le garde tente chaque geste, et aucune écriture ne doit partir
  // (`designer_exemplaire_facture`, `defaire_exemplaire_facture`). Pas encore lues, la fiche reste « en cours » jusqu'à ce que
  // l'écran appelant les rende : ce cas est joué par ExemplaireDeLaFacture.test.tsx, la lecture n'étant pas la sienne.
  { nom: 'FichePiece (exemplaire : factures lues en partie)', fichier: 'pages/dossier/FichePiece.tsx', rendre: () => (
    <Dossier1>
      <FichePiece santeDuDossier={TIERS_DES_PIECES_COMME_HIER}
        dossierId="d1" categories={[]} sousDossiers={[]} tiersCategories={[]} tiersCategoriesCabinet={[]} tiersConnus={[]}
        piece={piece({ type_piece: 'vente' })} commentaires={[]} onClose={rien} onSaved={rien}
        onCommentaireAjoute={rien} onCommentaireSupprime={rien} horsDeFrance={FICHES_RECUES}
        exemplaire={{
          factures: { lignes: [facture()], complete: false, motif: '1 ligne lue sur 2 annoncées' },
          relireLesFactures: async () => {}, anneeFigeante: null, gelIncomplet: null, relirePiece: async () => null,
        }}
      />
    </Dossier1>
  ) },
  // Ce que la pièce est (étape VF6c) : les factures lues en entier par l'écran appelant, la fiche lit elle-même la bascule du
  // dossier, le pont, les liens, le virement mixte et le journal (lib/marquesDeLaPieceLecture.ts). Retenues, la section dit
  // qu'elle lit, « Valider » attend, et aucun geste n'est offert — le second garde tente chacun, et rien ne doit partir
  // (`designer_exemplaire_facture`, `declarer_vente_hors_des_factures`…).
  { nom: 'FichePiece (ce que la pièce est : factures lues)', fichier: 'pages/dossier/FichePiece.tsx', rendre: () => (
    <Dossier1>
      <FichePiece santeDuDossier={TIERS_DES_PIECES_COMME_HIER}
        dossierId="d1" categories={[]} sousDossiers={[]} tiersCategories={[]} tiersCategoriesCabinet={[]} tiersConnus={[]}
        piece={piece({ type_piece: 'vente' })} commentaires={[]} onClose={rien} onSaved={rien}
        onCommentaireAjoute={rien} onCommentaireSupprime={rien} horsDeFrance={FICHES_RECUES}
        exemplaire={{
          factures: { lignes: [facture()], complete: true, motif: null },
          relireLesFactures: async () => {}, anneeFigeante: null, gelIncomplet: null, relirePiece: async () => null,
        }}
      />
    </Dossier1>
  ) },
  { nom: 'FicheHorsDeFrance', fichier: 'pages/dossier/FicheHorsDeFrance.tsx', rendre: () => (
    <Dossier1><FicheHorsDeFrance dossierId="d1" piece={piece()} pieceModifiee={false} donnees={FICHES_RECUES} sansTexteLu={false} /></Dossier1>
  ) },
  { nom: 'FinancementTab', fichier: 'pages/dossier/FinancementTab.tsx', rendre: () => <Dossier1><FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={false} dossierId="d1" assujettiTva={false} modeComptable="tresorerie" /></Dossier1> },
  // Basculé (ligne 28.65) : il lit aussi les sources des écritures de ses ventes facturées, d'où la situation tire les frais
  // d'un mouvement d'encaissements — retenues avec le reste, elles ne laissent rien affirmer ni écrire.
  { nom: 'FinancementTab (basculé)', fichier: 'pages/dossier/FinancementTab.tsx', rendre: () => <Dossier1><FinancementTab plan={PLAN_PAR_DEFAUT} ventesParLesFactures={true} dossierId="d1" assujettiTva={false} modeComptable="tresorerie" /></Dossier1> },
  { nom: 'ImmobilisationsTab', fichier: 'pages/dossier/ImmobilisationsTab.tsx', rendre: () => <Dossier1><ImmobilisationsTab codeNaf={null} dossierId="d1" assujettiTva={false} plan={PLAN_PAR_DEFAUT} mode="tresorerie" /></Dossier1> },
  { nom: 'InformationsTab', fichier: 'pages/dossier/InformationsTab.tsx', rendre: () => (
    <Dossier1><InformationsTab dossierId="d1" dossierNom="Dossier fictif" dossierSiret={null} dossierAdresse={null} dossierCabinetId={null} dossierDenomination={null} dossierRcsVille={null} dossierFormeJuridique={null} dossierCapital={null} dossierCodeNaf={null} onCodeNafUpdated={rien} modele={TRESORERIE} onIdentiteUpdated={rien} versionDuDossier="2026-11-29T08:00:00Z" onDossierARelire={rien} onReglageUpdated={rien} onPlanRelu={rien} onDepartEcrit={rien} dossierPremiereAnneeTenue={undefined} exercicesClosOuValides={{ cloturees: [], validees: [] }} onPremiereAnneeTenueUpdated={rien} /></Dossier1>
  ) },
  // Les purges de minimisation (RGPD5-Q1 et Q2) : chaque section lit son compte au montage ; avant le retour, ni « rien à
  // purger » ni bouton.
  { nom: 'PurgesDeMinimisation', fichier: 'pages/dossier/PurgesDeMinimisation.tsx', rendre: () => (
    <Dossier1><PurgeDesEmpreintesAssuranceMaladie dossierId="d1" /><PurgeDesConversationsDeLAssistant dossierId="d1" /></Dossier1>
  ) },
  { nom: 'PacksTab', fichier: 'pages/dossier/PacksTab.tsx', rendre: () => <Dossier1><PacksTab dossierId="d1" dossierNom="Dossier fictif" /></Dossier1> },
  { nom: 'PiecesTab', fichier: 'pages/dossier/PiecesTab.tsx', rendre: () => <Dossier1><PiecesTab codeNaf={undefined} dossierId="d1" ventesParLesFactures={false} /></Dossier1> },
  { nom: 'PlateformeClientModal', fichier: 'pages/dossier/PlateformeClientModal.tsx', rendre: () => (
    <Dossier1><PlateformeClientModal espace="cabinet" dossierId="d1" dossierSiret="12345678901234" ventesParLesFactures={false} onClose={rien} onImported={rien} /></Dossier1>
  ) },
  { nom: 'RevisionTab', fichier: 'pages/dossier/RevisionTab.tsx', rendre: () => (
    <Dossier1>
      <RevisionTab premiereAnneeTenue={null} codeNaf={null} dossierId="d1" modele={TRESORERIE} assujettiTva={false} periodiciteTva="trimestrielle" statutTva={null} ventesParLesFactures={false} onNavigate={rien} />
    </Dossier1>
  ) },
  { nom: 'StatistiquesTab (trésorerie)', fichier: 'pages/dossier/StatistiquesTab.tsx', rendre: () => (
    <Dossier1><StatistiquesTab dossierId="d1" onNavigate={rien} modele={modeleDeTest('tresorerie')} /></Dossier1>
  ) },
  { nom: 'StatistiquesTab (engagement)', fichier: 'pages/dossier/StatistiquesTab.tsx', rendre: () => (
    <Dossier1><StatistiquesTab dossierId="d1" onNavigate={rien} modele={modeleDeTest('engagement')} /></Dossier1>
  ) },
  { nom: 'SourceDesVentesCard', fichier: 'pages/dossier/SourceDesVentesCard.tsx', rendre: () => <Dossier1><SourceDesVentesCard dossierId="d1" onReglageRendu={rien} /></Dossier1> },
  { nom: 'SuperPdpModal', fichier: 'pages/dossier/SuperPdpModal.tsx', rendre: () => <Dossier1><SuperPdpModal espace="cabinet" dossierId="d1" onClose={rien} onImported={rien} /></Dossier1> },
  // Les connexions du client (étape P4b) : la section de « Mes ventes », et les deux fenêtres en mode client.
  { nom: 'ConnexionsClient', fichier: 'pages/dossier/ConnexionsClient.tsx', rendre: () => (
    <Dossier1><ConnexionsClient dossierId="d1" connexion={undefined} connexionErreur={null} relireConnexion={async () => {}} /></Dossier1>
  ) },
  { nom: 'PlateformeClientModal (client)', fichier: 'pages/dossier/PlateformeClientModal.tsx', rendre: () => (
    <Dossier1><PlateformeClientModal espace="client" dossierId="d1" onClose={rien} /></Dossier1>
  ) },
  { nom: 'SuperPdpModal (client)', fichier: 'pages/dossier/SuperPdpModal.tsx', rendre: () => (
    <Dossier1><SuperPdpModal espace="client" dossierId="d1" onClose={rien} /></Dossier1>
  ) },
  { nom: 'SupplementsTab', fichier: 'pages/dossier/SupplementsTab.tsx', rendre: () => <Dossier1><SupplementsTab dossierId="d1" /></Dossier1> },
  { nom: 'TransmissionFactureModal', fichier: 'pages/dossier/TransmissionFactureModal.tsx', rendre: () => (
    <Dossier1><TransmissionFactureModal espace="cabinet" acces={ACCES_EN_COURS} dossierId="d1" facture={facture()} statutTva="redevable" articleExoneration={null} numeroTvaAttribue={false} onClose={rien} onUpdated={rien} /></Dossier1>
  ) },
  { nom: 'TvaTab', fichier: 'pages/dossier/TvaTab.tsx', rendre: () => (
    <Dossier1>
      <TvaTab
        dossierId="d1" plan={PLAN_PAR_DEFAUT} assujettiTva statutTva="redevable" articleExoneration={null} numeroTvaAttribue={false} siret={null}
        onStatutUpdated={rien} periodicite="trimestrielle" surDebits={false} onRegimeUpdated={rien} modeComptable="tresorerie"
        versionDuDossier="2026-11-29T08:00:00Z" onDossierARelire={rien}
        ventesParLesFactures
      />
    </Dossier1>
  ) },
  { nom: 'VehiculesCard', fichier: 'pages/dossier/VehiculesCard.tsx', rendre: () => <Dossier1><VehiculesCard dossierId="d1" modele={TRESORERIE} /></Dossier1> },
  { nom: 'VirementsTab', fichier: 'pages/dossier/VirementsTab.tsx', rendre: () => <Dossier1><VirementsTab dossierId="d1" modele={TRESORERIE} /></Dossier1> },
  { nom: 'VoletSocialCard', fichier: 'pages/dossier/VoletSocialCard.tsx', rendre: () => (
    <Dossier1><VoletSocialCard autresImpotsNonRendus={0} dossierId="d1" annee={2025} valeurs={new Map()} blocage={null} /></Dossier1>
  ) },
  // Les pièces jointes écartées à la réception par e-mail (ligne 22.7) : montées seules, l'onglet Justificatifs les monte
  // aussi ; rien ne se dit ni ne s'offre avant leur lecture.
  { nom: 'PiecesJointesEcartees', fichier: 'pages/dossier/PiecesJointesEcartees.tsx', rendre: () => (
    <Dossier1><PiecesJointesEcartees dossierId="d1" /></Dossier1>
  ) },
  // « Règlements » (étape A3) : la vue de l'onglet Factures, montée seule — au cabinet, et au client sans « Banque ».
  { nom: 'ReglementsSection', fichier: 'pages/dossier/ReglementsSection.tsx', rendre: () => (
    <Dossier1><ReglementsSection espace="cabinet" acces={ACCES_EN_COURS} compteCaisse="530000" dossierId="d1" statutTva="redevable" /></Dossier1>
  ) },
  { nom: 'ReglementsSection (client)', fichier: 'pages/dossier/ReglementsSection.tsx', rendre: () => (
    <Dossier1><ReglementsSection espace="client" banque={false} dossierId="d1" statutTva="redevable" /></Dossier1>
  ) },
  // « Articles » (étape A2a) : la vue du catalogue, montée seule — au cabinet, et au client « Ventes ».
  { nom: 'ArticlesVue', fichier: 'pages/dossier/ArticlesVue.tsx', rendre: () => (
    <Dossier1><ArticlesVue espace="cabinet" acces={ACCES_EN_COURS} dossierId="d1" /></Dossier1>
  ) },
  { nom: 'ArticlesVue (client)', fichier: 'pages/dossier/ArticlesVue.tsx', rendre: () => (
    <Dossier1><ArticlesVue espace="client" dossierId="d1" /></Dossier1>
  ) },
  // « Clients » (étape A4b1) : la vue du fichier des clients, montée seule — au cabinet, et au client « Ventes ». Un dossier de soins
  // pour le cabinet : sa ligne d'information ne se dit pas non plus avant la lecture.
  { nom: 'ContactsVue', fichier: 'pages/dossier/ContactsVue.tsx', rendre: () => (
    <Dossier1><ContactsVue espace="cabinet" acces={ACCES_EN_COURS} dossierId="d1" articleExoneration="cgi_261_4_1" /></Dossier1>
  ) },
  { nom: 'ContactsVue (client)', fichier: 'pages/dossier/ContactsVue.tsx', rendre: () => (
    <Dossier1><ContactsVue espace="client" dossierId="d1" articleExoneration={null} /></Dossier1>
  ) },
  // Le formulaire d'un devis lit les contacts pour « Choisir un client » (sous DEVIS_CITENT_UN_CONTACT) : ni « aucun client »
  // ni un choix avant le retour.
  { nom: 'ContactsVue (clients sans activité)', fichier: 'pages/dossier/ContactsVue.tsx', rendre: () => {
    devisContactGarde.leve = true
    return <Dossier1><ContactsVue espace="cabinet" acces={ACCES_EN_COURS} dossierId="d1" articleExoneration={null} /></Dossier1>
  } },
  { nom: 'DevisSaisieModal', fichier: 'pages/dossier/DevisSaisieModal.tsx', rendre: () => { devisContactGarde.leve = true; return (
    <DevisSaisieModal espace="cabinet" dossierId="d1" statutTva="redevable" articleExoneration={null} cible={{ nouveau: true }}
      depart={saisieDuDevis(null, { aujourdHui: '2026-11-06', statutTva: 'redevable', articleExoneration: null })}
      lignesDeDepart={[ligneDevisVide('redevable', 'l0')]} aujourdHui="2026-11-06"
      emission={{ dossier: { nom: 'D', siret: null, adresse: null, forme_juridique: null, denomination_imprimee: null }, cabinet: true }}
      occupe={false} erreur={null} retenue={null} onClose={() => {}} onEnregistrer={() => {}} />
  ) } },
  // « Devis » (étape P6a1) : la vue des devis, montée seule — au cabinet, et au client « Ventes ». Ni « aucun devis », ni un
  // geste, avant la lecture des devis et de leurs liens.
  { nom: 'DevisVue', fichier: 'pages/dossier/DevisVue.tsx', rendre: () => (
    <Dossier1>
      <DevisVue espace="cabinet" dossierId="d1" dossierNom="Atelier fictif" dossierSiret={null} dossierAdresse={null} statutTva="redevable" articleExoneration={null} numeroTvaAttribue={false} onOuvrirFacture={() => {}} />
    </Dossier1>
  ) },
  { nom: 'DevisVue (client)', fichier: 'pages/dossier/DevisVue.tsx', rendre: () => (
    <Dossier1>
      <DevisVue espace="client" dossierId="d1" dossierNom="Atelier fictif" dossierSiret={null} dossierAdresse={null} statutTva={null} articleExoneration={null} numeroTvaAttribue={false} onOuvrirFacture={() => {}} />
    </Dossier1>
  ) },
  // « Adresse de réception » (étape A6b1) : la fenêtre, montée seule — au cabinet, et chez le client « Ventes ». Rien ne se dit ni
  // ne s'offre avant la lecture des adresses et du SIRET du dossier.
  { nom: 'AdresseReceptionModal', fichier: 'pages/dossier/AdresseReceptionModal.tsx', rendre: () => (
    <Dossier1><AdresseReceptionModal espace="cabinet" dossierId="d1" onClose={rien} /></Dossier1>
  ) },
  { nom: 'AdresseReceptionModal (client)', fichier: 'pages/dossier/AdresseReceptionModal.tsx', rendre: () => (
    <Dossier1><AdresseReceptionModal espace="client" dossierId="d1" onClose={rien} /></Dossier1>
  ) },
  // « Paramètres » (étape A5b1) : la vue des paramètres de facturation, montée seule — au cabinet, et au client « Ventes ». Rien ne
  // se dit ni ne s'offre avant la lecture des versions.
  { nom: 'ParametresVue', fichier: 'pages/dossier/ParametresVue.tsx', rendre: () => (
    <Dossier1><ParametresVue espace="cabinet" acces={ACCES_EN_COURS} dossierId="d1" /></Dossier1>
  ) },
  { nom: 'ParametresVue (client)', fichier: 'pages/dossier/ParametresVue.tsx', rendre: () => (
    <Dossier1><ParametresVue espace="client" dossierId="d1" /></Dossier1>
  ) },
  // « Logo des factures » (étape A5c2a) : le bloc de la carte « Paramètres en cours », monté seul sur une version qui désigne un
  // logo — au cabinet, et au client « Ventes ». Le fichier se lit dans le seau ; avant son retour, ni image, ni « aucun logo »,
  // ni geste de dépôt.
  { nom: 'LogoDesFactures', fichier: 'pages/dossier/LogoDesFactures.tsx', rendre: () => (
    <Dossier1>
      <LogoDesFactures dossierId={DOSSIER_DU_LOGO} espace="cabinet" courante={VERSION_AVEC_LOGO} versions={[VERSION_AVEC_LOGO]}
        occupe={false} erreur={null} message={null} onPoser={rien} onRedeposer={rien} onProposerLeRetrait={rien} />
    </Dossier1>
  ) },
  { nom: 'LogoDesFactures (client)', fichier: 'pages/dossier/LogoDesFactures.tsx', rendre: () => (
    <Dossier1>
      <LogoDesFactures dossierId={DOSSIER_DU_LOGO} espace="client" courante={VERSION_AVEC_LOGO} versions={[VERSION_AVEC_LOGO]}
        occupe={false} erreur={null} message={null} onPoser={rien} onRedeposer={rien} onProposerLeRetrait={rien} />
    </Dossier1>
  ) },
]

// Les fichiers qui parlent à la base sans RIEN lire au montage : ils lisent ou écrivent sur un geste, ou reçoivent leurs
// données de l'écran qui les ouvre (et qui, lui, est monté ici). Chacun avec sa raison.
const SANS_LECTURE_AU_MONTAGE: Record<string, string> = {
  'pages/dossier/RetraitDUnImport.tsx': 'BanqueTab (monté ici) la monte avec le drapeau `RETRAIT_D_UN_IMPORT_PREVU` (levé le 29/12/2026, la n° '
    + '128 en production ; baissé, elle ne rend ni ne lit rien) ; elle ne lit rien au montage — les relevés contrôlés, les mouvements et les '
    + 'comptes viennent de l’onglet, lus en entier par lui, une lecture partielle n’offrant aucun geste —, ne lit ce qui cite les '
    + 'mouvements d’un relevé qu’au clic, et n’écrit que sur « Retirer cet import », après la confirmation, sous son verrou '
    + '(RetraitDUnImport.test.tsx, et BanqueTab.test.tsx pour le drapeau dans ses deux états)',
  'pages/dossier/BiensMixtesDeLaCaseCC.tsx': 'ne lit rien : reçoit de Clôture (montée ici) la réintégration des biens mixtes que sa 2035 '
    + 'a calculée, et n’en dit que des phrases ; le relevé la voit par `partProfessionnelleDesBiensDesMoteurs`, qui n’importe de la lecture '
    + 'que son TYPE ; rien rendu sans part de l’exercice, donc rien le drapeau baissé (partProfessionnelleDesBiensDesMoteurs.test.ts)',
  'pages/dossier/PartsProfessionnellesDesBiens.tsx': 'ImmobilisationsTab la monte avec le drapeau `PART_PROFESSIONNELLE_DES_BIENS_PREVUE` '
    + '(baissé, la préparée 65 pas appliquée : elle ne rend ni ne lit rien) ; son propre test (PartsProfessionnellesDesBiens.test.tsx) éprouve '
    + '« Chargement… » avant la lecture, aucun geste sur une lecture ratée, une année figée ou un bien suivi comme véhicule, un seul envoi '
    + 'pour deux clics ; n’écrit que sur « Enregistrer la part », « Enregistrer les changements » et « Retirer »',
  'pages/dossier/VehiculesDeLaCaseCC.tsx': 'ne lit rien : reçoit de Clôture (montée ici) la réintégration des véhicules que sa 2035 a '
    + 'calculée, et n’en dit que des phrases ; le relevé la voit par `vehiculesAuReelDesMoteurs`, qui n’importe de la lecture que '
    + 'son TYPE (effacé à la compilation) ; rien rendu sans véhicule de l’exercice, donc rien le drapeau baissé (vehiculesAuReelDesMoteurs.test.ts)',
  'components/ApercuDuFichier.tsx': 'ne lit aucune liste : l’adresse signée du seul fichier que lui donne la fiche qui le monte '
    + '(FichePiece, montée ici ; FicheDocument), et ne rend RIEN avant son retour — ni cadre vide ni « aucun aperçu » ; refusée, '
    + '« Aperçu indisponible » ; un chemin hors du dossier, jamais demandé (DocumentsTab.test.tsx)',
  'pages/dossier/FicheDocument.tsx': 'reçoit de l’onglet Documents (DocumentsTab, monté ici) le document, ce qui le cite et ses '
    + 'gestes, lus en entier par l’onglet ; ne lit le texte lu qu’au clic, « Chargement… » jusqu’à son retour, et n’écrit rien '
    + 'elle-même : chaque geste est la fonction de l’onglet (DocumentsTab.test.tsx)',
  'pages/dossier/CategoriesDuDossierCard.tsx': 'drapeau `CATEGORIES_DU_DOSSIER_PREVUES` baissé : ne rend ni ne lit rien ; levé, '
    + 'son propre test (CategoriesDuDossierCard.test.tsx) éprouve « Chargement… » avant la lecture et aucun geste sur une lecture partielle',
  'pages/dossier/ModeleDuCabinetDossierCarte.tsx': 'drapeau `MODELE_DU_CABINET_PREVU` baissé : ne rend ni ne lit rien ; levé, '
    + 'son propre test (ModeleDuCabinetDossierCarte.test.tsx) éprouve « Lecture du modèle… » avant la lecture, aucun bouton sur '
    + 'un modèle refusé ou vide, et le verrou relâché après la relecture du plan',
  'pages/dossier/CategoriesDeLaBalance.tsx': 'montée par la seule carte de la balance, derrière `CATEGORIES_DU_DOSSIER_PREVUES` baissé ; '
    + 'levée, CategoriesDuDossierCard.test.tsx éprouve « Chargement… », puis rien de coché ni de deviné',
  'pages/dossier/HausseDuChiffreDAffairesCard.tsx': 'drapeau `HAUSSE_DU_CHIFFRE_D_AFFAIRES_PREVUE` baissé : ne rend ni ne lit rien ; '
    + 'levé, son propre test (HausseDuChiffreDAffairesCard.test.tsx) éprouve « Chargement… » avant la lecture et aucun formulaire '
    + 'sur une lecture ratée',
  'pages/dossier/AlerteHausseDuChiffreDAffaires.tsx': 'drapeau `HAUSSE_DU_CHIFFRE_D_AFFAIRES_PREVUE` baissé : ne rend ni ne lit rien ; '
    + 'levé, son propre test (AlerteHausseDuChiffreDAffaires.test.tsx) éprouve le silence avant la lecture et aucun geste sur une '
    + 'lecture ratée',
  'pages/dossier/AvisDuRegimeSpecialBnc.tsx': 'un avis sans geste (BNC-138) : ne rend rien avant sa lecture ni sur une lecture '
    + 'muette (partielle, année non couverte, engagement) ; son propre test (AvisDuRegimeSpecialBnc.test.tsx) l’éprouve',
  'components/HaussesDuChiffreDAffaires.tsx': 'drapeau `HAUSSE_DU_CHIFFRE_D_AFFAIRES_PREVUE` baissé : ne rend ni ne lit rien ; levé, '
    + 'son propre test (HaussesDuChiffreDAffaires.test.tsx) éprouve le silence avant les lectures et une ligne discrète sur une '
    + 'lecture ratée, jamais « aucune hausse »',
  'components/PaiementsAssuranceMaladie.tsx': 'drapeau `PAIEMENTS_ASSURANCE_MALADIE_PREVUS` baissé : ne rend ni ne lit rien ; '
    + 'levé, son propre test (PaiementsAssuranceMaladie.test.tsx) éprouve « Chargement… » avant la lecture, aucun geste sur une '
    + 'lecture partielle (les associations de NOE5b comprises), et un seul envoi pour deux clics ; dans l’onglet Banque, elle reçoit '
    + 'la lecture de l’onglet (BanqueTab, monté ici), et BanqueTab.assuranceMaladie.test.tsx éprouve l’association : rien de lu ni de '
    + 'monté sous les drapeaux baissés, aucun geste sur une lecture partielle, un appel pour deux clics',
  'components/FactureAssuranceMaladie.tsx': 'drapeau `FACTURES_ASSURANCE_MALADIE_PREVUES` baissé : ne rend ni ne lit rien ; '
    + 'levé, son propre test (FactureAssuranceMaladie.test.tsx) éprouve « Chargement… » avant la lecture, aucun geste sur une '
    + 'lecture partielle, et un seul envoi pour deux clics',
  'components/DuContrePaye.tsx': 'drapeau `DU_CONTRE_PAYE_PREVU` baissé : ne rend ni ne lit rien ; levé, son propre test '
    + '(DuContrePaye.test.tsx) éprouve « Chargement… » avant le retour des deux lectures, et qu’une lecture partielle ne confronte '
    + 'rien et le dit ; en lecture seule, elle n’offre aucun geste qui écrive ; dans « Ma banque » (DU-Q3), '
    + 'ClientBanque.duContrePaye.test.tsx éprouve rien de lu ni de monté sous le drapeau baissé, aucun bouton ni champ, et une '
    + 'lecture partielle dite sans aucun chiffre',
  'components/CopieDesFichiers.tsx': 'drapeau `COPIE_DES_FICHIERS_PREVUE` baissé : ne rend ni ne lit rien ; levé, son propre test '
    + '(CopieDesFichiers.test.tsx) éprouve la lecture avant le rappel, et le geste sur une lecture partielle (aucun ZIP)',
  'components/DeuxFacteursDesComptes.tsx': 'drapeau `DEUX_FACTEURS_EXIGES_EXPORTE` baissé : ne rend ni ne lit rien ; levé, '
    + 'son propre test (DeuxFacteursDesComptes.test.tsx) éprouve « Chargement… » avant la lecture et aucun geste illisible',
  'components/BarreDossiers.tsx': 'reçoit la liste des dossiers de la coque (Layout, montée ici) et son état de chargement',
  'pages/dossier/StatutTvaCard.tsx': 'reçoit le statut de TVA du dossier ; n’écrit que sur « Enregistrer »',
  'pages/dossier/SortieDUnBien.tsx': 'drapeau `SORTIE_D_IMMOBILISATION_PREVUE` baissé : ImmobilisationsTab ne la monte pas ; levé, elle '
    + 'reçoit de l’onglet le bien, sa sortie et toutes celles du dossier, lues en entier, et ne lit rien ; aucun geste sur une lecture '
    + 'partielle (son propre test, SortieDUnBien.test.tsx) ; n’écrit que sur « Sortir du registre », « Corriger » et « Retirer la sortie »',
  'pages/dossier/RecettesDAvantLaReprise.tsx': 'drapeau `RECETTES_D_AVANT_LA_REPRISE_PREVUES` baissé : ImmobilisationsTab ne la monte '
    + 'pas ; levé, elle reçoit de l’onglet les recettes lues avec les conditions de la sortie, en entier, et ne lit rien ; aucun geste '
    + 'sur une lecture partielle ou illisible (son propre test, RecettesDAvantLaReprise.test.tsx) ; n’écrit que sur « Enregistrer », '
    + '« Corriger » et « Retirer »',
  'pages/dossier/PartNonDeductibleDeLaPiece.tsx': 'FichePiece la monte sous le drapeau `PART_NON_DEDUCTIBLE_PREVUE` (levé avec sa '
    + 'migration ; baissé, elle ne rend ni ne lit rien) ; son propre test (PartNonDeductibleDeLaPiece.test.tsx) éprouve « Chargement… » avant la '
    + 'lecture, aucun geste sur une lecture ratée, un seul envoi pour deux clics ; n’écrit que sur « Poser la part », « Remplacer la '
    + 'part » et « Retirer la part »',
  'pages/dossier/VehiculesAuReel.tsx': 'VehiculesCard la monte avec le drapeau `VEHICULES_AU_REEL_PREVUS` (levé avec ses migrations ; '
    + 'baissé, elle ne rend ni ne lit rien) ; son propre test (VehiculesAuReel.test.tsx) éprouve « Chargement… » avant la lecture, aucun geste '
    + 'sur une lecture ratée, une année au barème ou figée, un seul envoi pour deux clics ; n’écrit que sur « Poser aux frais réels », '
    + '« Enregistrer les changements » et « Retirer »',
  'pages/dossier/BlanchissageADomicile.tsx': 'EcrituresLibresSection la monte sur le clic « Évaluer le blanchissage à domicile », jamais '
    + 'au montage de l’onglet ; elle ne lit que l’option des 2 % (lireLesDeductionsDuMedecin, BLANCH-Q2 (A)) et n’écrit rien ; son test '
    + '(EcrituresLibresSection.test.tsx) éprouve « Lecture de l’option… » avant le retour, l’avis sur une option choisie, « illisible » sur '
    + 'une lecture ratée, le silence hors du secteur 1',
  'pages/dossier/DeductionsDuMedecin.tsx': 'drapeau `DEDUCTIONS_DU_MEDECIN_PREVUES` baissé : ClotureTab la monte avec le drapeau, et elle '
    + 'ne rend ni ne lit rien ; levé, son propre test (DeductionsDuMedecin.test.tsx) éprouve « Chargement… » avant la lecture, aucun '
    + 'geste sur une lecture ratée ou une année figée, un seul envoi pour deux clics ; n’écrit que sur « Enregistrer les données », '
    + '« Enregistrer les changements » et « Retirer »',
  'pages/dossier/CategoriesCouvertes.tsx': 'la section des déductions du médecin la monte avec le drapeau `CATEGORIES_COUVERTES_PREVUES` '
    + '(levé avec sa migration, 304 ; baissé, elle ne rend ni ne lit rien) ; son propre test (CategoriesCouvertes.test.tsx) éprouve '
    + '« Chargement… » avant la lecture, aucune case sur une lecture ratée, un seul envoi pour deux clics ; n’écrit qu’au clic '
    + 'd’une case, après une confirmation',
  'pages/dossier/SeuilsPropresDeLaFranchise.tsx': 'l’onglet TVA la monte avec le drapeau `NATURES_ET_SEUILS_PROPRES_PREVUS` '
    + '(baissé jusqu’à la préparée 39 ; baissé, elle ne rend ni ne lit rien) ; son propre test (SeuilsPropresDeLaFranchise.test.tsx) '
    + 'éprouve « Chargement… » avant la lecture, aucune case sur une lecture ratée, un seul envoi pour deux clics ; n’écrit qu’au clic '
    + 'de la case, après une confirmation',
  'pages/dossier/NaturesDeRecette.tsx': 'la carte des catégories du dossier la monte avec le drapeau `NATURES_ET_SEUILS_PROPRES_PREVUS` '
    + '(baissé jusqu’à la préparée 39 ; baissé, elle ne rend ni ne lit rien) ; son propre test (NaturesDeRecette.test.tsx) éprouve '
    + '« Chargement… » avant la lecture, aucun choix sur une lecture ratée, un seul envoi pour deux changements ; n’écrit qu’au '
    + 'changement d’une nature, après une confirmation',
  'pages/dossier/PremiereAnneeTenueCard.tsx': 'drapeau `PREMIERE_ANNEE_TENUE_PREVUE` baissé : InformationsTab ne la monte pas ; levé, elle '
    + 'ne lit rien — elle reçoit la première année et la version du dossier lus par la page (DossierDetail), et ne se monte pas quand '
    + 'cette lecture ne portait pas la colonne ; son test (PremiereAnneeTenueCard.test.tsx) éprouve le refus avant le clic, un seul '
    + 'envoi pour deux clics, la version retenue et le dossier relu quand aucune ligne n’est rendue ; n’écrit que sur « Enregistrer »',
  'pages/dossier/CodeNafCard.tsx': 'ne lit rien — elle reçoit le code NAF et la version du dossier lus par la page (DossierDetail), '
    + 'et InformationsTab ne la monte pas quand l’un des deux n’est pas lu ; son test (CodeNafCard.test.tsx) éprouve le refus avant le '
    + 'clic, un seul envoi pour deux clics, la version retenue et le dossier relu quand aucune ligne n’est rendue ; n’écrit que sur '
    + '« Enregistrer »',
  'pages/dossier/ValidationExerciceCard.tsx': 'reçoit les préalables de la Clôture (montée ici) ; ne valide que sur un clic',
  'pages/dossier/SaisiesDuCabinet2035Card.tsx': 'reçoit la lecture des saisies de la Clôture (drapeau `SAISIES_2035_EXPORTEES` '
    + 'baissé : non montée) ; son test (SaisiesDuCabinet2035Card.test.tsx) éprouve « chargement… » et aucun geste sur une lecture '
    + 'incomplète ; n’écrit que sur « Enregistrer les saisies »',
  'pages/dossier/Saisies2035ECard.tsx': 'reçoit la lecture des saisies de l’annexe 2035-E de la Clôture (drapeau '
    + '`SAISIES_2035E_EXPORTEES` levé le 13/11/2026 : montée par elle) ; son test (Saisies2035ECard.test.tsx) éprouve « chargement… » et aucun '
    + 'geste sur une lecture incomplète ; n’écrit que sur « Enregistrer les saisies de l’annexe »',
  'pages/dossier/AffectationDuResultatCard.tsx': 'drapeau `AFFECTATION_EXPORTEE` baissé : ne se monte pas (ClotureTab) et ne lit '
    + 'rien ; levé, son propre test (AffectationDuResultatCard.test.tsx) éprouve « Chargement… » avant la lecture, aucun geste sur une '
    + 'lecture incomplète ou un exercice non validé ; n’écrit que sur « Enregistrer / Remplacer la décision » et « Retirer la décision »',
  'pages/dossier/ImportDesFactures.tsx': 'drapeau `IMPORT_DES_FACTURES_OFFERT` baissé : ne rend ni ne lit rien ; levé, son propre '
    + 'test (ImportDesFactures.test.tsx) éprouve « Chargement… » avant la lecture et aucun geste sur une lecture illisible ; '
    + 'n’écrit que sur « Poser la date de reprise », « Importer » et « Retirer l’import »',
  'pages/dossier/DepartDuClientCard.tsx': 'drapeau `DEPART_DU_CLIENT_PREVU` baissé : ne rend rien ; levé, elle ne lit pas — elle '
    + 'reçoit le départ lu par InformationsTab (`useDepartDuDossier`) ; son test (DepartDuClientCard.test.tsx) éprouve « Chargement… » '
    + 'avant la lecture et aucun geste sur une lecture illisible',
  'pages/dossier/DepotDesHonorairesCard.tsx': 'drapeau `DEPOT_DES_HONORAIRES_PREVU` baissé : ne rend ni ne lit rien ; levé, montée '
    + 'dans le seul dossier du cabinet, son test (DepotDesHonorairesCard.test.tsx) éprouve « Chargement… » avant la lecture, aucun '
    + 'geste sur une lecture illisible ni sur une liste de factures lue en partie ; n’écrit que sur « Déposer chez le client »',
  'pages/dossier/FichesLieesSection.tsx': 'drapeau `FICHES_LIEES_PREVUES` baissé : ContactsVue ne la monte pas, rien ne se lit ; '
    + 'levée, montée au cabinet seul, elle se tait hors du dossier du cabinet ; son test (FichesLieesSection.test.tsx) éprouve '
    + '« Chargement… » avant la lecture, aucun geste sur une liste de contacts partielle ni sur une lecture illisible ; n’écrit que '
    + 'sur « Relier ce dossier », « Enregistrer », « Retirer » et « Reprendre », par les fonctions SQL des contacts',
  'pages/dossier/HonorairesAFacturerCard.tsx': 'drapeau `HONORAIRES_FACTURES_PREVUS` baissé : ne rend ni ne lit rien ; levé, montée '
    + 'dans le seul dossier du cabinet, son test (HonorairesAFacturerCard.test.tsx) éprouve « Chargement… » avant la lecture, aucun '
    + 'geste sur une lecture illisible ni sur une liste de factures lue en partie, jamais « aucune lettre » avant d’avoir lu ; '
    + 'n’écrit que sur « Facturer »',
  'pages/dossier/DossierDuCabinetCard.tsx': 'drapeau `DOSSIER_DU_CABINET_PREVU` baissé : ne rend rien ; levé, elle ne lit pas — elle '
    + 'reçoit la désignation lue par InformationsTab (`useDesignationDuDossier`) ; son test (DossierDuCabinetCard.test.tsx) éprouve '
    + '« Chargement… » avant la lecture, aucun geste sur une lecture illisible ni pour un membre ; n’écrit que sur « Désigner… » '
    + 'et « Retirer la désignation »',
  'pages/dossier/ComptesBancairesCard.tsx': 'drapeau `COMPTES_BANCAIRES_PREVUS` baissé : ne rend ni ne lit rien ; levé, son propre '
    + 'test (ComptesBancairesCard.test.tsx) éprouve « Chargement… » avant la lecture et aucun geste sur une lecture illisible ; '
    + 'n’écrit que sur « Créer le compte » et « Enregistrer la correction »',
  'components/DossiersSansLettreDuCabinet.tsx': 'montée sous la liste des dossiers, ne lit qu’avec `actif` (le module des honoraires '
    + 'ouvert et la liste revenue sans erreur) ; son test (DossiersSansLettreDuCabinet.test.tsx) éprouve qu’elle se tait avant le retour '
    + 'de la lecture et qu’une lecture illisible le dit sans rien compter ; n’écrit rien (OEC9-Q1 (A))',
  'pages/dossier/LettresDeMissionCard.tsx': 'drapeau `LETTRES_DE_MISSION_PREVUES` baissé : ne rend ni ne lit rien ; levé, montée '
    + 'dans le seul dossier du cabinet, son test (LettresDeMissionCard.test.tsx) éprouve « Chargement… » avant la lecture et aucun '
    + 'geste sur une lecture illisible ; n’écrit que sur ses gestes, chacun par sa fonction SQL',
  'pages/dossier/DossierPermanentSection.tsx': 'reçoit les entrées du dossier permanent de l’onglet Révision (monté ici) ; '
    + 'les lettres de mission ne se lisent que drapeau `LETTRES_DE_MISSION_PREVUES` levé, et tant qu’elles ne sont pas '
    + 'revenues la lettre de mission ne se dit ni en vigueur ni absente (`sansEntreeNiLettre`, lettresDuClient.test.ts) ; '
    + 'n’écrit rien par elles',
  'pages/dossier/MissionsEnVigueurCard.tsx': 'drapeau `LETTRES_DE_MISSION_PREVUES` baissé : ne rend ni ne lit rien ; levé, son test '
    + '(LettresDeMissionCard.test.tsx) éprouve qu’un dossier du cabinet fermé, ou une lecture que la base refuse (LM5-Q2, '
    + '`MISSIONS_DU_CLIENT_PREVUES`), ne se dit jamais « aucune lettre » ; n’écrit rien',
  'pages/dossier/NumerotationDesFacturesCard.tsx': 'drapeau `CARTE_DE_LA_NUMEROTATION_OFFERTE` baissé : ne rend ni ne lit rien ; levé, son propre '
    + 'test (NumerotationDesFacturesCard.test.tsx) éprouve « Chargement… » avant la lecture, aucun geste sur une lecture illisible ou '
    + 'pour un membre de l’équipe ; n’écrit que sur « Poser le modèle », « Confirmer la fin » et « Lever ces trous »',
  'pages/dossier/ParametresDesCotisationsCard.tsx':'reçoit la lecture des paramètres des cotisations du volet social '
    + '(VoletSocialCard, montée ici ; drapeau `PARAMETRES_DES_COTISATIONS_EXPORTES` levé le 07/11/2026) ; son test '
    + '(ParametresDesCotisationsCard.test.tsx) éprouve « chargement… » et aucun formulaire sur une lecture incomplète ; '
    + 'n’écrit que sur « Enregistrer les paramètres »',
  'pages/dossier/ParametresDesCotisationsDeLOnglet.tsx': 'l’emballage de ParametresDesCotisationsCard dans l’onglet Cotisations '
    + '(COT-DEBUT-Q1) : il lit les paramètres et la profession de l’exercice et les passe à la carte, sans rien écrire lui-même ; son test '
    + '(ParametresDesCotisationsDeLOnglet.test.tsx) éprouve qu’aucun formulaire ne s’offre sur des paramètres lus en partie, et celui de la carte le reste',
  'pages/Login.tsx': 'se connecte, ou demande un lien « Mot de passe oublié », à la soumission du formulaire ; ne lit rien avant',
  'pages/NouveauMotDePasse.tsx': 'ne lit rien ; change le mot de passe à la soumission du formulaire',
  'pages/CodeDeConnexion.tsx': 'reçoit les appareils que porte la session ; ne vérifiez le code qu’à la soumission du formulaire',
  'pages/RestaurationCard.tsx': 'lit le fichier choisi et écrit sur un clic',
  'components/SousLaLectureDuDossier.tsx': 'la porte de trois routes du client (B6b) : drapeau `LECTURES_DU_CLIENT_RESSERREES` '
    + 'baissé, aucun appel ; levé, elle relit la case « Dossier » et ne monte l’écran que sur la case vraie — « Chargement… » avant, '
    + 'la phrase de la route fermée ou de la portée illisible sinon, jamais une liste ni un vide ; aucun geste à elle '
    + '(SousLaLectureDuDossier.test.tsx joue les quatre états)',
  'pages/dossier/SauvegardeCard.tsx': 'lit le dossier entier sur le clic « Télécharger la sauvegarde »',
  'pages/dossier/PaquetDArchiveBouton.tsx': 'lit l’exercice validé et ses pièces sur le clic « Paquet d’archive » '
    + '(lib/paquetDArchiveLecture.ts : lue en partie, aucun paquet ; PaquetDArchiveBouton.test.tsx) ; n’écrit rien en base',
  'pages/dossier/ExportVersUnLogiciel.tsx': 'drapeau `EXPORT_VERS_UN_LOGICIEL_OFFERT` baissé : l’onglet Écritures ne le monte pas ; '
    + 'levé, il reçoit le FEC de l’onglet, aux mêmes préalables, mesure le poids des justificatifs sur la case cochée et ne les lit '
    + 'qu’au clic « Télécharger l’archive » (ExportVersUnLogiciel.test.tsx) ; drapeau `REGLAGES_D_EXPORT_PREVUS` baissé, il ne lit ni '
    + 'n’écrit rien en base ; levé, il lit les réglages gardés du dossier au clic qui l’ouvre, « Lecture… » sans formulaire tant '
    + 'qu’ils ne sont pas revenus, rien de prérempli ni d’enregistrement offert sur une lecture ratée ou partielle, et n’écrit '
    + 'qu’au clic « Enregistrer ces réglages », par la fonction de la base, puis relit',
  'pages/dossier/AjouterDocumentsModal.tsx': 'lit et dépose sur un dépôt de fichiers',
  'pages/dossier/ImportDossierModal.tsx': 'lit et dépose sur le choix d’un dossier de fichiers',
  'pages/dossier/CategoriserTiersModal.tsx': 'reçoit pièces, catégories et règles de PiecesTab ; écrit sur un clic',
  'pages/dossier/FicheMouvement.tsx': 'reçoit le relevé de BanqueTab ; n’ouvre un justificatif que sur un clic',
  'pages/dossier/RemedeDuReleve.tsx': 'drapeau `REMEDE_DU_RELEVE_PREVU` levé le 20/12/2026 (REL-BQ1-Q10 (A)) ; baissé, BanqueTab ne le '
    + 'monte pas, rien ne se lit ; levé, il reçoit de BanqueTab (monté ici), hors de sa relecture, les relevés qui ne tiennent plus, '
    + 'le relevé et la frontière, lit ce qui cite les mouvements en trop, « Lecture de ce qui cite ces mouvements… » sans aucun '
    + 'geste tant qu’elle n’est pas revenue, ni sur une lecture partielle ; ne retire qu’au clic confirmé, après une relecture de '
    + 'ce qui cite le mouvement, puis relit l’onglet (RemedeDuReleve.test.tsx)',
  'components/EnvoyerEmailModal.tsx': 'n’appelle la fonction d’envoi que sur un clic',
  'components/FilCommentaires.tsx': 'reçoit le fil de l’écran qui l’ouvre ; n’écrit qu’à l’envoi',
  'pages/dossier/BilanReleveStatuts.tsx': 'reçoit le relevé des statuts que l’écran qui l’offre a lancé sur un clic (FacturesTab, EncaissementsFactureModal, PlateformeClientModal, montés ici)',
  'components/CarteEtatDuDossier.tsx': 'drapeau levé (ETAT_DU_DOSSIER_EXPORTE, la migration phase_des_exercices en production depuis le 07/11/2026) ; baissé, ni lecture ni carte au montage de l’accueil ; levé, un squelette avant la lecture, une lecture refusée dite, la réponse d’une société quittée tue — CarteEtatDuDossier.test.tsx ; n’écrit rien',
  'context/AuthContext.tsx': 'pas un écran : tant qu’il lit la session, App ne montre que « Chargement… »',
  'context/OptionsDuCabinetContext.tsx': 'pas un écran : le drapeau baissé, aucune lecture ; levé, tant qu’il lit les modules du '
    + 'cabinet (état `lecture`), App ne montre que « Chargement… », et aucun module ne s’ouvre avant le retour (OptionsDuCabinetContext.test.tsx)',
  'context/ModulesDuDossier.tsx': 'pas un écran : le drapeau baissé, aucune lecture ; levé, tant qu’il lit les modules du cabinet du '
    + 'dossier (état `lecture`), la page du dossier ne monte aucun onglet et la barre latérale attend ; la réponse d’un dossier quitté '
    + 'n’écrit rien (ModulesDuDossier.test.tsx, DossierDetail.test.tsx) ; n’écrit rien en base',
  'pages/TuilesVentesClient.tsx': 'ne lit plus (étape A6b2) : reçoit la lecture des ventes de l’accueil (AccueilVentesClient, montée ici) et ne fait que compter ses pastilles ; n’écrit rien',
  'pages/PaiementParMaCaisse.tsx': 'reçoit de « Mes pièces » (ClientUpload) une caisse lue en entier et rejouée et des pièces lues en entier (caisseDeMesPieces) — rien ne le monte avant ; ne paie ni ne retire qu’au clic confirmé, puis relit la caisse (ClientUpload.caisse.test.tsx)',
  'pages/dossier/ReglementParLaCaisse.tsx':'reçoit de la fiche d’une pièce (FichePiece, que PiecesTab ouvre) la caisse que l’onglet a lue (lireLaCaisseDuDossier), « Lecture de la caisse du dossier… » tant qu’elle n’est pas revenue, et rien le drapeau baissé ; ne règle ni ne retire un paiement qu’au clic confirmé, sur une caisse lue en entier (ReglementParLaCaisse.test.tsx)',
  'pages/dossier/ExemplaireDeLaFacture.tsx': 'reçoit de la fiche d’une pièce (FichePiece, montée ici, que PiecesTab ouvre) les factures émises validées, le gel de la pièce et ce qu’elle est (la bascule, le pont, les liens, le journal, que la fiche lit), « en cours » tant qu’ils ne sont pas revenus ; ne désigne, ne défait, ne déclare ni ne retire qu’au clic confirmé, et seulement sur des lectures entières (ExemplaireDeLaFacture.test.tsx)',
  'pages/dossier/OuvertureEclateeCarte.tsx': 'drapeau `COMPTES_BANCAIRES_PREVUS` baissé : l’onglet Écritures ne la monte pas ; levé, elle reçoit de l’onglet l’état tiré des comptes, du relevé, des contrôles et du brouillon, « Chargement… » tant qu’ils ne sont pas revenus pour ce dossier, et n’écrit qu’au clic confirmé (EcrituresTab.ouvertureEclatee.test.tsx)',
  'pages/dossier/EcrituresLibresSection.tsx': 'drapeau `ECRITURES_LIBRES_PREVUES` baissé : l’onglet Écritures ne la monte pas et rien n’est lu ; levé, elle reçoit de l’onglet la lecture des écritures libres, « Chargement… » tant qu’elle n’est pas revenue pour ce dossier, le motif et aucun geste lue en partie ; n’écrit et ne retire qu’au clic confirmé, par les deux fonctions de la base (EcrituresLibresSection.test.tsx)',
  'pages/dossier/VentesFactureesEcritures.tsx': 'reçoit de l’onglet Écritures (monté ici, et basculé dans « EcrituresTab (ventes facturées) ») les états des ventes facturées, nuls tant que le brouillon et les ventes facturées ne sont pas revenus en entier ; n’écrit, ne retire et ne choisit un compte qu’au clic confirmé (EcrituresTab.ventesFacturees.test.tsx)',
  'pages/dossier/EnvoisDuClient.tsx': 'reçoit les envois du client et les accès de BanqueTab (monté ici), « en cours » tant qu’ils ne sont pas revenus ; n’ouvre un justificatif, n’écarte une proposition et ne supprime un message que sur un clic confirmé, et seulement sur des envois lus en entier',
  'pages/dossier/TraceDesDroitsDesAcces.tsx': 'monté par AccesTab (ici) une fois la liste des accès revenue, jamais avant ; sa lecture (la trace) dit « Chargement… » avant son retour, ne dit « aucun » que d’une trace lue en entier, et n’écrit rien (AccesTab.trace.test.tsx)',
  'pages/DerniersEnvoisAccueil.tsx': 'ne lit rien au montage : reçoit de l’accueil du client (ClientHome, monté ici) ses derniers envois, qu’il ne monte qu’une fois les pièces et documents revenus ; n’ouvre un fichier qu’au toucher, sous verrou, et n’écrit rien (DerniersEnvoisAccueil.test.tsx)',
}

// LES PHRASES FIXES qui contiennent un mot du vide sans rien affirmer d'une liste : une explication, une consigne. Chacune
// avec son écran, sa raison et son nombre d'occurrences — un nombre qui change dit que l'écran a changé.
// La règle du retrait d'un import, telle que la carte « Relevés importés » l'écrit (pages/dossier/RetraitDUnImport.tsx).
const TEXTE_DE_LA_CARTE_DES_RETRAITS = 'Chaque relevé importé, avec ses soldes ou sans : son fichier, sa période (sans ses soldes, le jour et l’heure de son import, puis les jours de ses mouvements) et ses mouvements. « Retirer cet import » retire ses mouvements, et son contrôle de solde s’il en a un, d’un seul geste ; un fichier du même nom importé plusieurs fois sans ses soldes se retire import par import. Une fois retirés tous les imports d’un nom sous ce compte, le nom du fichier redevient libre, et le même relevé peut s’importer sous le bon compte. Seul se retire un relevé dont aucun mouvement n’est rapproché, classé ou écrit, hors d’un exercice validé, et dont le retrait ne fait pas cesser de tenir un autre relevé du compte.'
const PHRASES_FIXES: { ecran: string; texte: string; fois: number; raison: string }[] = [
  {
    ecran: 'BanqueTab', texte: TEXTE_DE_LA_CARTE_DES_RETRAITS, fois: 1,
    raison: 'la règle du retrait d’un import, écrite dans la carte « Relevés importés » (sous RETRAIT_D_UN_IMPORT_PREVU, levé le 29/12/2026), pas ce qui a été lu',
  },
  {
    ecran: 'BanqueTab (basculé)', texte: TEXTE_DE_LA_CARTE_DES_RETRAITS, fois: 1,
    raison: 'la règle du retrait d’un import, écrite dans la carte « Relevés importés » (sous RETRAIT_D_UN_IMPORT_PREVU, levé le 29/12/2026), pas ce qui a été lu',
  },
  {
    ecran: 'AccesTab', texte: ceQueDitLaCaseComptes(), fois: 1,
    raison: 'ce que la case « Comptes » ouvre (sous SITUATIONS_PUBLIEES_EXPORTEES, levé le 07/11/2026), pas ce qui a été lu',
  },
  {
    ecran: 'AccesTab', texte: ceQueDitLaCaseAchatsSelon(true, ACHATS_REGLES_PAR_LE_RELEVE_PREVUS), fois: 1,
    raison: 'ce que la case « Achats » ouvre, notes de frais comprises (sous ACHATS_DU_CLIENT_PREVUS et NOTES_DE_FRAIS_PREVUES, levés le 03/12/2026), et ce que le relevé règle sous ACHATS_REGLES_PAR_LE_RELEVE_PREVUS (levé le 08/12/2026, 303), pas ce qui a été lu',
  },
  {
    ecran: 'AccesTab', texte: ceQueDitLaCaseFrais(), fois: 1,
    raison: 'ce que la case « Notes de frais » ouvre (sous NOTES_DE_FRAIS_PREVUES, levé le 03/12/2026), pas ce qui a été lu',
  },
  { ecran: 'ClientHome', texte: 'Trois étapes, rien à trier de ton côté.', fois: 1, raison: 'le mode d’emploi de l’accueil' },
  {
    ecran: 'DevisSaisieModal', texte: '0,00 €', fois: 3,
    raison: 'les totaux des lignes que le formulaire porte (HT, TVA, TTC), calculés de la saisie, pas de ce qui a été lu',
  },
  {
    ecran: 'ClientCaisse', fois: 1, raison: 'le rappel fixe de la conception (§ 7) : ce que le praticien garde chez lui, pas ce qui a été lu',
    texte: 'Garde ton cahier de recettes : le détail, recette par recette, reste chez toi. Aucun nom ici.',
  },
  {
    ecran: 'EncaissementsFactureModal', fois: 1, raison: 'ce que la fenêtre fait, pas ce qu’elle a lu',
    texte: 'TTC. Un encaissement s’enregistre ici, au registre du dossier ; rien ne part vers une plateforme ni vers l’administration.',
  },
  {
    ecran: 'EncaissementsFactureModal (mouvement imposé)', fois: 1, raison: 'ce que la fenêtre fait, pas ce qu’elle a lu',
    texte: 'TTC. Un encaissement s’enregistre ici, au registre du dossier ; rien ne part vers une plateforme ni vers l’administration.',
  },
  {
    ecran: 'EncaissementsFactureModal (contre-passation imposée)', fois: 1, raison: 'ce que la fenêtre fait, pas ce qu’elle a lu',
    texte: 'TTC. Un encaissement s’enregistre ici, au registre du dossier ; rien ne part vers une plateforme ni vers l’administration.',
  },
  {
    ecran: 'EncaissementsFactureModal (client, facture source)', fois: 1, raison: 'ce que la fenêtre fait, aux mots du client',
    texte: 'TTC. Un encaissement s’enregistre ici, au registre de ton activité ; rien ne part vers une plateforme ni vers l’administration.',
  },
  {
    ecran: 'PlateformeClientModal', fois: 1, raison: 'la règle de l’import, pas un résultat',
    texte: 'Les factures que le client reçoit et émet par sa plateforme agréée arrivent ici, chacune en pièce « à valider » : rien n’est validé ni catégorisé sans vous.',
  },
  {
    ecran: 'SuperPdpModal', fois: 1, raison: 'la règle de l’import, pas un résultat',
    texte: "Récupère automatiquement les factures de ce dossier via Super PDP (plateforme agréée DGFiP) : reçues (achats) comme émises (ventes). Chaque facture importée arrive en Pièces avec le statut « à valider », comme un import classique — rien n'est jamais validé automatiquement.",
  },
  {
    ecran: 'TvaTab', fois: 1, raison: 'ce que le statut de TVA (une propriété du dossier, reçue) implique',
    texte: 'Ses factures portent la TVA : aucune mention d’exonération n’y est proposée.',
  },
  {
    ecran: 'StatistiquesTab (engagement)', fois: 1, raison: 'le mode d’emploi des comptes de tiers',
    texte: 'Le lettrage se déduit du rapprochement bancaire : la facture et ses règlements portent le même code dans le FEC (EcritureLet). Ce qui se solde entre pièces sans mouvement — une facture et son avoir — se lettre à la main : cochez les pièces d’un même tiers qui se soldent ensemble, puis « Lettrer ensemble ». Aucune écriture n’est modifiée, et un lettrage fait à la main se défait. La vue lit tout le brouillon d’écritures, exercices précédents et à-nouveaux compris : une pièce dont l’écriture n’est pas encore générée n’y est pas. La balance d’un exercice, au-dessus, compte ses propres écritures et son ouverture — la balance reprise, ou les soldes reportés de l’exercice précédent, écrits à sa validation — : tant que l’exercice précédent n’est pas validé, un compte de tiers peut donc y porter un autre solde. Un montant se lit du côté du compte : ce qui reste à payer à un fournisseur, à encaisser d’un client, ce qui est dû au dirigeant ; un montant négatif dit l’inverse, un avoir à recevoir ou un trop-payé à rendre.',
  },
]

// Ce qui affirme le vide ou un compte : « aucun », « rien », ou un zéro isolé (« 0 », « 0 pièce », « 0,00 € »).
const AFFIRMATION = /\b(aucun|aucune|rien)\b|(^|[^\d,.])0(\s|$|,00)/i

// Le texte rendu, un morceau par nœud de texte, hors des choix d'une liste déroulante (« — Aucun — » est un choix, pas
// une affirmation).
function morceaux(): string[] {
  const resultat: string[] = []
  const marcheur = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = marcheur.nextNode(); n; n = marcheur.nextNode()) {
    if (n.parentElement?.closest('option')) continue
    const texte = (n.textContent ?? '').replace(/\s+/g, ' ').trim()
    if (texte) resultat.push(texte)
  }
  return resultat
}

// Ce qui dit qu'on attend encore : le texte « Chargement… » ou une zone `aria-busy`.
function attendEncore(): boolean {
  return morceaux().includes('Chargement…') || document.querySelector('[aria-busy="true"]') !== null
}

async function laisserPasser(tours = 6) {
  for (let i = 0; i < tours; i++) {
    await act(async () => { await new Promise<void>((resolve) => setTimeout(resolve, 0)) })
  }
}

async function monter(ecran: Ecran) {
  // Les écrans journalisent leurs refus ; ce garde les provoque, il n'a pas à les lire.
  const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
  render(<>{ecran.rendre()}</>)
  await laisserPasser()
  journal.mockRestore()
}

// Les modules de `src/lib` qui parlent à la base, directement ou par un autre module de `src/lib`.
function modulesQuiLisent(racine: string): Set<string> {
  const dossierLib = join(racine, 'lib')
  const imports = new Map<string, string[]>()
  for (const fichier of readdirSync(dossierLib)) {
    if (!/\.tsx?$/.test(fichier) || /\.test\.tsx?$/.test(fichier)) continue
    const texte = readFileSync(join(dossierLib, fichier), 'utf8')
    imports.set(fichier.replace(/\.tsx?$/, ''), [...texte.matchAll(/(?:from\s+|import\s*\(\s*)['"]\.\/([A-Za-z0-9]+)(?:\.tsx?)?['"]/g)].map((m) => m[1]))
  }
  const lisent = new Set(['supabase'])
  for (let change = true; change;) {
    change = false
    for (const [module, cibles] of imports) {
      if (!lisent.has(module) && cibles.some((c) => lisent.has(c))) { lisent.add(module); change = true }
    }
  }
  return lisent
}

// Les fichiers d'écran et de composant qui importent l'un de ces modules. Le contrôle des gardiens (02/12/2026) : la liste
// des dossiers d'écrans était tenue à la main (un sous-dossier neuf, `components/caisse/`, lui échappait), et l'import se
// lisait entre apostrophes seulement (`from "../lib/x"` et `import('../lib/x')` lui échappaient). Le relevé part de chaque
// sous-dossier de `src/` hors de `lib/` et `test/`, et lit les deux guillemets et l'import dynamique.
function dossiersDEcrans(racine: string, dossier = ''): string[] {
  const sortie: string[] = []
  for (const nom of readdirSync(join(racine, dossier))) {
    const chemin = dossier === '' ? nom : `${dossier}/${nom}`
    if (dossier === '' && (nom === 'lib' || nom === 'test')) continue
    if (statSync(join(racine, chemin)).isDirectory()) sortie.push(chemin, ...dossiersDEcrans(racine, chemin))
  }
  return sortie
}

function fichiersQuiLisent(racine: string): string[] {
  const lisent = modulesQuiLisent(racine)
  const resultat: string[] = []
  for (const dossierEcrans of dossiersDEcrans(racine)) {
    for (const fichier of readdirSync(join(racine, dossierEcrans))) {
      if (!fichier.endsWith('.tsx') || fichier.endsWith('.test.tsx')) continue
      const chemin = join(racine, dossierEcrans, fichier)
      const texte = readFileSync(chemin, 'utf8')
      const modules = [...texte.matchAll(/(?:from\s+|import\s*\(\s*)['"](?:\.\.\/)+lib\/([A-Za-z0-9]+)(?:\.tsx?)?['"]/g)].map((m) => m[1])
      if (modules.some((m) => lisent.has(m))) resultat.push(relative(racine, chemin))
    }
  }
  return resultat.sort()
}

const SRC = join(process.cwd(), 'src')

beforeAll(() => {
  // Une date fixe : l'accueil du client et la Checklist comptent les mois écoulés.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-10-09T10:00:00Z'))
})
afterEach(() => { cleanup(); caisseDuGarde.levee = false; inventaireGarde.leve = false; planDepuisLaBalanceGarde.leve = true; devisContactGarde.leve = false; achatsGarde.leve = false; notesDeFraisGarde.leve = false })
afterAll(() => { vi.useRealTimers() })

// LE PLAN COMPTABLE DU DOSSIER (ligne 43, étape PC3) : la page d'un dossier le lit avec lui (`plan_du_dossier`) et ne monte
// aucun onglet sans lui. Lu « vide », il serait incomplet, et la page dirait sa lecture ratée au lieu de monter ses onglets :
// le faux client rend le plan par défaut, un rôle par ligne, comme la base pour un dossier qui n'en règle aucun.
beforeAll(() => {
  etat.rendusRpc['rpc:plan_du_dossier'] = ROLES_DE_LA_BASE.map((r) => ({
    role: r.role, compte: r.compteDefaut, libelle: r.libelleDefaut, prefixe_auxiliaire: r.prefixeAuxiliaireDefaut, origine: 'application',
  }))
  // L'OUVERTURE DU DOSSIER AU COMPTE (23Q2Q2Q1-Q1) : un booléen ou rien. Lue « vide » — une liste —, elle serait illisible, et la
  // page dirait sa lecture ratée au lieu de monter ses onglets ; le faux client répond comme la base au chef du cabinet.
  etat.rendusRpc['rpc:admin_du_dossier'] = true
  // LES MODULES DU CABINET DU DOSSIER (OPT3-Q1) : une liste de modules ; tous, comme la base pour un cabinet existant le jour de
  // la migration — sans eux, la page ne monterait que le socle.
  etat.rendusRpc['rpc:modules_ouverts_du_dossier'] = [...TOUS_LES_MODULES]
})

describe('aucun écran n’affirme le vide avant d’avoir lu', () => {
  it('la liste des écrans part de tous les fichiers qui lisent la base', () => {
    const lisent = fichiersQuiLisent(SRC)
    // Plancher : un scanner qui ne trouverait rien serait aveugle, pas rassurant.
    expect(lisent.length).toBeGreaterThanOrEqual(45)
    const couverts = new Set([...ECRANS.map((e) => e.fichier), ...Object.keys(SANS_LECTURE_AU_MONTAGE)])
    expect(lisent.filter((f) => !couverts.has(f))).toEqual([])
    // Et rien d'inventé : chaque entrée des deux listes désigne un fichier qui lit vraiment.
    expect([...couverts].filter((f) => !lisent.includes(f))).toEqual([])
  })

  // Le contrôle des gardiens (02/12/2026) : l'écran qui lit, planté sous trois formes dans une arborescence factice — l'import
  // canonique, l'import entre guillemets doubles replié sur plusieurs lignes, l'import dynamique dans un sous-dossier neuf ;
  // et un module qui ne lit pas, qui ne compte pas.
  it('le relevé des écrans qui lisent voit chaque forme d’import, dans tout sous-dossier — défauts PLANTÉS', () => {
    const racine = mkdtempSync(join(tmpdir(), 'ecrans-'))
    const ecrire = (chemin: string, texte: string) => { mkdirSync(dirname(join(racine, chemin)), { recursive: true }); writeFileSync(join(racine, chemin), texte) }
    try {
      ecrire('lib/supabase.ts', 'export const supabase = {}')
      ecrire('lib/lecture.ts', 'import { supabase } from "./supabase"\nexport const lire = () => supabase')
      ecrire('lib/pur.ts', 'export const calculer = () => 1')
      ecrire('pages/Canonique.tsx', "import { lire } from '../lib/lecture'")
      ecrire('pages/Replie.tsx', 'import {\n  lire,\n} from\n  "../lib/lecture"')
      ecrire('components/caisse/Dynamique.tsx', "const m = await import('../../lib/lecture.ts')")
      ecrire('components/Pur.tsx', "import { calculer } from '../lib/pur'")
      for (const vide of ['pages/dossier', 'components/widgets', 'context']) mkdirSync(join(racine, vide), { recursive: true })
      expect(fichiersQuiLisent(racine)).toEqual(['components/caisse/Dynamique.tsx', 'pages/Canonique.tsx', 'pages/Replie.tsx'])
    } finally { rmSync(racine, { recursive: true, force: true }) }
  })

  for (const ecran of ECRANS) {
    it(`${ecran.nom} : rien ne s’affirme avant les lectures, et l’attente se lève sur un succès comme sur un refus`, async () => {
      // 1. Toutes les lectures retenues.
      reinitialiser('retenir')
      etat.lignesUniques = { dossiers: dossier() }
      await monter(ecran)
      const avant = morceaux()
      expect(etat.demandes.size, 'un écran qui ne demande rien n’a rien prouvé').toBeGreaterThan(0)
      // Et il a rendu quelque chose : du texte, ou ses squelettes (la Checklist n'a que cela avant ses lectures).
      expect(avant.length > 0 || document.querySelector('.skeleton') !== null, 'un écran vide n’a rien prouvé').toBe(true)

      const phrases = PHRASES_FIXES.filter((p) => p.ecran === ecran.nom)
      const affirmations = avant.filter((t) => AFFIRMATION.test(t) && !phrases.some((p) => p.texte === t))
      expect(affirmations, 'affirmé avant toute lecture').toEqual([])
      for (const p of phrases) expect(avant.filter((t) => t === p.texte), p.raison).toHaveLength(p.fois)
      // Un tableau sans ligne se lit comme une liste vide, même sans un mot : avant toute lecture, il n'en paraît aucun.
      const tableauxVides = [...document.querySelectorAll('table')]
        .filter((table) => table.querySelectorAll('tbody tr').length === 0)
        .map((table) => table.getAttribute('aria-label') ?? table.querySelector('thead')?.textContent ?? '(sans titre)')
      expect(tableauxVides, 'un tableau vide avant toute lecture').toEqual([])

      // 2. Les lectures reviennent vides : l'attente se lève.
      await act(async () => { libererTout('vide') })
      await laisserPasser()
      expect(attendEncore(), 'encore en attente après des lectures revenues').toBe(false)
      cleanup()

      // 3. Les lectures sont refusées : l'attente se lève aussi — sur le refus, pas sur un « Chargement… » éternel.
      reinitialiser('refus')
      await monter(ecran)
      expect(attendEncore(), 'encore en attente après des lectures refusées').toBe(false)
    })
  }
})

// LE DOSSIER PERMANENT DE LA RÉVISION (ligne 41, étape R7, phase C) : ni « Consigner une entrée », ni « Nouvelle version », ni
// « Retirer » avant que sa lecture soit revenue — la section n'existe pas tant que l'onglet attend — ; revenue, la section
// s'ouvre sur « Consigner une entrée » seul, et aucune des deux fonctions n'a été appelée. Ajouté à côté du garde de l'onglet
// Révision, qui monte l'écran entier : les deux tables de l'étape, la lecture du dossier permanent comprise, y sont retenues.
describe('le dossier permanent n’offre aucun geste avant que sa lecture soit revenue', () => {
  const GESTES_DU_DOSSIER_PERMANENT = /Consigner une entrée|Nouvelle version|^Retirer/
  const boutons = () => [...document.querySelectorAll('button')].map((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim())

  it('RevisionTab : retenu, aucun de ses gestes ; revenu, « Consigner une entrée » seul, et rien d’écrit', async () => {
    const ecran = ECRANS.find((e) => e.nom === 'RevisionTab')
    expect(ecran, 'l’onglet Révision est monté par le garde').toBeDefined()
    reinitialiser('retenir')
    etat.lignesUniques = { dossiers: dossier() }
    await monter(ecran as Ecran)
    expect(etat.demandes.has('dossier_permanent'), 'la lecture du dossier permanent est demandée au montage').toBe(true)
    expect(boutons().filter((b) => GESTES_DU_DOSSIER_PERMANENT.test(b))).toEqual([])
    expect(document.querySelector('section[aria-label="Dossier permanent"]')).toBeNull()

    await act(async () => { libererTout('vide') })
    await laisserPasser()
    expect(boutons().filter((b) => GESTES_DU_DOSSIER_PERMANENT.test(b))).toEqual(['Consigner une entrée'])
    expect(etat.ecritures.filter((e) => /permanent/.test(e))).toEqual([])
  })

  // R7C-Q1 (12/10/2026) : la section s'offre quel que soit l'exercice — et, sur un dossier neuf, quand AUCUNE année n'est à
  // choisir. Elle n'attend que ses lectures, mais elle n'en est pas moins muette tant que l'onglet n'a pas lu : sans exercice
  // choisi non plus, ni geste, ni phrase sur l'exercice avant le retour des lectures.
  it('RevisionTab sans exercice choisi : retenu, ni geste ni phrase ; revenu, la section seule, et rien d’écrit', async () => {
    reinitialiser('retenir')
    etat.lignesUniques = { dossiers: dossier() }
    await monter({
      nom: 'RevisionTab (sans exercice)', fichier: 'pages/dossier/RevisionTab.tsx',
      rendre: () => (
        <MemoryRouter>
          <FournisseurPanneauDroit>
            <ExercicesValidesProvider exercices={[]} relire={async () => {}}>
              <AnneeProvider defaut="toutes">
                <RevisionTab premiereAnneeTenue={null} codeNaf={null} dossierId="d1" modele={TRESORERIE} assujettiTva={false} periodiciteTva="trimestrielle" statutTva={null} ventesParLesFactures={false} onNavigate={rien} />
              </AnneeProvider>
            </ExercicesValidesProvider>
            <EmplacementPanneauDroit />
          </FournisseurPanneauDroit>
        </MemoryRouter>
      ),
    })
    expect(etat.demandes.has('dossier_permanent'), 'la lecture du dossier permanent est demandée au montage').toBe(true)
    expect(boutons().filter((b) => GESTES_DU_DOSSIER_PERMANENT.test(b))).toEqual([])
    expect(document.querySelector('section[aria-label="Dossier permanent"]')).toBeNull()
    expect(document.body.textContent).not.toMatch(/Aucun exercice n’est encore à réviser|choisissez-en un en tête du dossier/)

    await act(async () => { libererTout('vide') })
    await laisserPasser()
    expect(boutons().filter((b) => GESTES_DU_DOSSIER_PERMANENT.test(b))).toEqual(['Consigner une entrée'])
    expect(document.body.textContent).toMatch(/Aucun exercice n’est encore à réviser/)
    expect(etat.ecritures.filter((e) => /permanent/.test(e))).toEqual([])
  })
})

// UNE LISTE PAS ENCORE REVENUE NE COMMANDE AUCUNE ÉCRITURE (CLAUDE.md, « Lectures et écritures »). La sœur de la lecture
// partielle : pendant la première lecture d'un écran, ses listes sont vides FAUTE D'AVOIR ÉTÉ LUES, et un geste qui écrit
// en s'appuyant sur elles — un dédoublonnage, une règle appliquée — écrit un doublon en base. L'import d'un relevé
// (Banque) et la création d'un échéancier (Cotisations) le faisaient.
//
// Chaque écran est monté sous le faux client, AUCUNE réponse ne revient — ni celles du montage, ni celles qu'un geste
// demande —, puis chaque geste offert est tenté, en profondeur : un fichier donné à chaque champ, chaque liste
// déroulante changée, chaque case cochée, chaque formulaire rempli et soumis, chaque bouton cliqué, et ce que chacun fait
// paraître aussitôt. Une écriture qui PART alors part sans rien avoir lu : elle doit figurer ci-dessous, avec la raison
// pour laquelle elle ne dépend d'aucune liste. Une écriture qu'un geste fait après sa PROPRE lecture (l'empreinte d'un
// fichier avant son dépôt) ne part pas ici — et c'est juste : sa lecture se fait au moment du clic.
//
// Ce que ce garde ne voit pas, et que les tests des écrans gardent : un geste qui n'est offert qu'à partir d'une ligne
// lue ou d'une réponse d'un service (la carte de connexion bancaire, l'échéancier lu sur un avis d'appel), un geste qui
// lit lui-même puis s'appuie AUSSI sur une liste du montage, et la fenêtre d'une relecture.
const ECRITURES_SANS_LISTE: { ecran: string; geste: string; ecritures: string[]; raison: string }[] = [
  // Le drapeau du modèle de plan du cabinet levé (PC5, 12/11/2026), « Créer » attend la lecture du modèle : elle n'écrit plus
  // avant elle. Baissé, l'état d'avant : un dossier neuf, saisi en entier.
  ...(MODELE_DU_CABINET_PREVU ? [] : [
    { ecran: 'DossiersList', geste: 'form « Nom du client', ecritures: ['dossiers insert'], raison: 'un dossier neuf, saisi en entier ; rien ne se dédoublonne' },
  ]),
  { ecran: 'SuperAdminPage', geste: 'form « Nom du cabinet', ecritures: ['fonction:create-cabinet'], raison: 'un cabinet neuf, saisi en entier' },
  { ecran: 'EquipePage', geste: 'form « Email', ecritures: ['fonction:create-team-member'], raison: 'la fonction reprend un compte existant' },
  // AccesTab, « form « Email du client » : admise jusqu'au 12/11/2026. Depuis que `DOSSIER_DU_CABINET_PREVU` est levé (LM1, en
  // production), le formulaire attend la désignation du dossier du cabinet, une lecture : avant elle, rien ne s'offre.
  ...(DOSSIER_DU_CABINET_PREVU ? [] : [{
    ecran: 'AccesTab', geste: 'form « Email du client', ecritures: ['fonction:create-client-access'],
    raison: 'la fonction reprend un compte existant, et la base refuse un second accès (unique (user_id, dossier_id))',
  }]),
  // CotisationsTab, « form « Échéance » (une échéance saisie à la main ne se dédoublonne pas) : admise jusqu'au 07/11/2026.
  // Depuis que `REGULARISATION_DES_COTISATIONS_EXPORTEE` est levé, le formulaire porte la description (TNS-Q2) ; l'année
  // payée et la part, remplies ici de « Valeur fictive », s'y refusent avant le clic, et rien ne part : aucune entrée.
  { ecran: 'FinancementTab', geste: 'form « Nom', ecritures: ['emprunts insert'], raison: 'un emprunt neuf, saisi en entier' },
  { ecran: 'FinancementTab (basculé)', geste: 'form « Nom', ecritures: ['emprunts insert'], raison: 'un emprunt neuf, saisi en entier' },
  { ecran: 'ImmobilisationsTab', geste: 'form « Ajouter une nature', ecritures: ['natures_immobilisation insert'], raison: 'une nature neuve, saisie en entier' },
  { ecran: 'PiecesTab', geste: 'button « + Sous-dossier', ecritures: ['sous_dossiers insert'], raison: 'un sous-dossier neuf, nommé à l’invite' },
  { ecran: 'SupplementsTab', geste: 'form « Type', ecritures: ['supplements insert'], raison: 'une prestation neuve, saisie en entier' },
  { ecran: 'SupplementsTab', geste: 'form « Nom de l\'associé', ecritures: ['comptes_courants_associes insert'], raison: 'un compte courant neuf, saisi en entier' },
  { ecran: 'TvaTab', geste: 'select « Trimestrielle', ecritures: ['dossiers update'], raison: 'la seule périodicité choisie, une propriété du dossier reçue de la page' },
  // L'exigibilité ne part plus ici (VERS-Q2, 30/11/2026) : la périodicité, tentée juste avant, est encore en vol — aucune réponse
  // ne revient —, et le verrou du régime grise les deux listes jusqu'à son retour (la version du dossier qu'elle rendra).
  {
    ecran: 'TvaTab', geste: 'button « Enregistrer', ecritures: ['dossiers update'],
    raison: 'le statut de TVA saisi dans sa carte (StatutTvaCard), une propriété du dossier reçue de la page',
  },
  { ecran: 'VehiculesCard', geste: 'button « + Ajouter un véhicule', ecritures: ['vehicules insert'], raison: 'une ligne vierge de l’exercice affiché ; un dossier a autant de véhicules qu’il veut' },
]

// Les écritures du MONTAGE, avant toute lecture : la page de retour de la banque finalise l'accord que l'adresse désigne.
const ECRITURES_AU_MONTAGE: Record<string, { ecritures: string[]; raison: string }> = {
  RetourBanque: {
    ecritures: ['fonction:banque-connexion (finaliser)'],
    raison: 'l’accord que désignent le code et l’état de l’adresse, rendus par la banque ; aucune liste n’y entre',
  },
}

// Les gestes qui LÈVENT sous jsdom, avec leur raison : ce qu'ils auraient fait après n'est pas vu.
const REMPLACER_LE_FICHIER = {
  geste: 'input[.pdf,.jpg,.jpeg,.png]',
  raison: 'remplacer le fichier d’une pièce lit le PDF fictif par pdf.js, que jsdom ne porte pas ; le fichier ne part qu’à « Enregistrer »',
}
const GESTES_QUI_LEVENT: Record<string, { geste: string; raison: string }> = {
  FichePiece: REMPLACER_LE_FICHIER,
  'FichePiece (exemplaire : factures lues en partie)': REMPLACER_LE_FICHIER,
  'FichePiece (ce que la pièce est : factures lues)': REMPLACER_LE_FICHIER,
}

// Mesurés le 09/10/2026 : 126 gestes tentés sur tous les écrans, et 26 écrans qui en offrent avant leurs lectures. Un peu
// de marge : un bouton retiré ne doit pas faire tomber le garde ; une exploration qui s'arrête au premier geste, si.
const PLANCHER_GESTES = 120
const PLANCHER_ECRANS = 24

// Les actions des Edge Functions qui LISENT : l'état d'une connexion, demandé à l'ouverture d'une carte. Le faux client
// note toute fonction appelée ; celles-ci n'écrivent rien.
const LECTURES_PAR_FONCTION = new Set([
  'fonction:banque-connexion (statut)', 'fonction:plateforme-agreee (statut)', 'fonction:superpdp-credentials (status)',
])

// Les fonctions SQL qui LISENT, appelées au montage : la couverture du relevé (l'Accueil et « Mes pièces » du client) et
// les droits de l'appelant (« Ma simulation »), espace client, étape P7. Le faux client note tout `rpc` comme une écriture
// possible ; celles-ci n'écrivent rien.
// Et le plan comptable d'un dossier (`plan_du_dossier`, ligne 43, étape PC3), que la page du dossier lit avec lui ; et les
// pièces jointes écartées que « Mes pièces » du client lit (`pieces_jointes_ecartees_du_client`, ligne 22.9), dès que la
// fonction est en base (`ECARTEES_DU_CLIENT_EXPORTEES`).
// Et l'état de la facture électronique (`etat_facture_electronique`, étape A6b2), lu par l'encart de l'accueil du client et la carte
// de la Vue d'ensemble du cabinet.
// Et le dernier changement du RIB des factures (`dernier_changement_de_rib`, étape A5b3b), lu par l'avis de la Vue d'ensemble du
// cabinet et de l'accueil du client « Ventes » ou « Banque » : une fonction de LECTURE (`stable`), qui n'écrit rien.
// Et les dossiers dont un RIB proposé attend le cabinet (`dossiers_au_rib_a_confirmer`, étape A5b3d), lus par son tableau de bord :
// une lecture aussi (`stable`).
// Et les ventes facturées de « Ma simulation » (`ventes_facturees_de_la_simulation`, chantier EC-Q3, étape VF8e), dès que la
// fonction est en base (`SIMULATION_VENTES_FACTUREES_EXPORTEE`) : une lecture (`stable`), qui n'écrit rien.
// Et l'ouverture d'un dossier au compte (`admin_du_dossier`, 23Q2Q2Q1-Q1), que la page d'un dossier lit avec lui, et la liste
// des dossiers (la coque, le tableau de bord) pour un dossier où le compte a un accès client : un prédicat (`stable`).
// Et la caisse d'un dossier jour par jour (`caisse_du_client`, ligne 26.6, étape C10), que « Ma caisse » lit (C12a) : une
// lecture (`stable`), qui n'écrit rien.
// Et les dépôts des honoraires du cabinet (`depots_des_honoraires`, `honoraires_deposes_au_dossier`, ligne 47, LM8), derrière
// `DEPOT_DES_HONORAIRES_PREVU` : des lectures (`stable`), qui n'écrivent rien.
// Et les pièces qu'une facture reprise cite, que « Ma simulation » lit (`pieces_citees_de_la_simulation`, A8Q5-Q2, migration
// `reprises_au_client`, en base depuis le 11/11/2026) : une lecture (`stable`), qui n'écrit rien.
// Et le modèle de plan du cabinet (`modele_du_cabinet`, ligne 43, PC5), que sa carte et « Nouveau dossier » lisent, derrière
// `MODELE_DU_CABINET_PREVU` : une lecture (`stable`), qui n'écrit rien.
// Et les lettres de mission proposées d'un client (`lettres_de_mission_du_client`, ligne 47, LM6, migration
// `lettres_du_client`, préparée), que « Mes lettres de mission » lit : une lecture (`stable`), qui n'écrit rien.
// Et les modules du cabinet d'un dossier (`modules_ouverts_du_dossier`, OPT1, en production depuis le 19/11/2026), que la page
// d'un dossier et la coque lisent (ModulesDuDossier.tsx) : une lecture (`stable`), qui n'écrit rien.
// Et les plafonds de l'assistant (`plafonds_de_l_assistant`, OPT1-Q3, en production depuis le 20/11/2026), que l'écran des cabinets
// du super-administrateur lit au chargement : une lecture (`stable`), qui n'écrit rien.
// Et les sommes du journal de consommation de l'assistant (`consommation_de_l_assistant`), que le même écran lit au chargement
// (ASSIST-Q1, en production depuis le 29/11/2026) : une lecture (`stable`), qui n'écrit rien.
// Et les deux comptes des purges de minimisation (`empreintes_des_lots_purgeables`, `conversations_de_l_assistant_purgeables`,
// RGPD5-Q1 et Q2, en production depuis le 29/11/2026), que leurs sections de l'onglet Informations lisent au montage : des
// lectures (`stable`), qui n'écrivent rien.
// Et le doublon au dépôt (`doublon_au_depot`, B6a, rangée dans l'export sous 296), que le dépôt du client demande avant tout
// envoi depuis que `CASE_DOSSIER_PREVUE` est levé (lib/depot.ts) : une lecture (`stable`), qui n'écrit rien.
// Et les factures d'achat que le relevé règle (`achats_regles_par_le_releve`, ACHREG-Q2 (B), rangée dans l'export sous 303), que
// « Mes achats » lit avec ses achats depuis que `ACHATS_REGLES_PAR_LE_RELEVE_PREVUS` est levé : une lecture (`stable`), qui
// n'écrit rien.
const LECTURES_PAR_RPC = new Set([
  'rpc:couverture_du_releve', 'rpc:droits_sur_le_dossier', 'rpc:plan_du_dossier', 'rpc:pieces_jointes_ecartees_du_client',
  'rpc:etat_facture_electronique', 'rpc:dernier_changement_de_rib', 'rpc:dossiers_au_rib_a_confirmer',
  'rpc:ventes_facturees_de_la_simulation', 'rpc:admin_du_dossier', 'rpc:caisse_du_client',
  'rpc:depots_des_honoraires', 'rpc:honoraires_deposes_au_dossier', 'rpc:pieces_citees_de_la_simulation',
  'rpc:modele_du_cabinet',
  'rpc:lettres_de_mission_du_client', 'rpc:modules_ouverts_du_dossier', 'rpc:plafonds_de_l_assistant',
  'rpc:consommation_de_l_assistant', 'rpc:empreintes_des_lots_purgeables', 'rpc:conversations_de_l_assistant_purgeables',
  'rpc:doublon_au_depot', 'rpc:achats_regles_par_le_releve',
])

// Ce qui referme ce qu'un geste a ouvert : tenté en dernier, sinon le formulaire disparaît avant d'être soumis.
const REFERMER = /^(Annuler|Fermer.*|×|Réduire.*)$/

function nomDuGeste(el: Element): string {
  const texte = (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 60)
  const accepte = el.getAttribute('accept')
  return `${el.tagName.toLowerCase()}${accepte ? `[${accepte}]` : ''} « ${texte} »`
}

function fichierPour(champ: HTMLInputElement): File {
  const accepte = (champ.getAttribute('accept') ?? '').toLowerCase()
  if (accepte.includes('csv')) {
    return new File(['Date;Libellé;Montant\n01/09/2026;PRLV FICTIF;-12,50\n02/09/2026;VIR FICTIF;100,00\n'], 'releve.csv', { type: 'text/csv' })
  }
  if (accepte.includes('json')) return new File(['{}'], 'sauvegarde.json', { type: 'application/json' })
  return new File(['%PDF-1.4 fictif'], 'document.pdf', { type: 'application/pdf' })
}

// Un champ qui pose un NOUVEAU mot de passe (`autocomplete="new-password"`) reçoit un mot de passe qui suit la règle du
// projet : sinon l'écran le refuse avant tout appel (lib/recuperationMotDePasse.ts), et sa création n'écrirait rien.
const MOT_DE_PASSE_FICTIF = 'Valeur-fictive-1'

function remplirLesChamps() {
  for (const champ of document.querySelectorAll<HTMLInputElement>('input')) {
    if (champ.disabled || champ.value || ['file', 'checkbox', 'radio', 'hidden', 'color'].includes(champ.type)) continue
    // Un champ numérique est un texte depuis ChampNombre (jamais `type="number"`) : il se reconnaît à son repère, et reçoit un nombre.
    const valeur = champ.autocomplete === 'new-password'
      ? MOT_DE_PASSE_FICTIF
      : champ.hasAttribute('data-champ-nombre') ? '100'
      : { number: '100', date: '2026-09-15', email: 'contact@exemple-fictif.fr', month: '2026-09' }[champ.type] ?? 'Valeur fictive'
    fireEvent.change(champ, { target: { value: valeur } })
  }
  for (const zone of document.querySelectorAll<HTMLTextAreaElement>('textarea')) {
    if (!zone.disabled && !zone.value) fireEvent.change(zone, { target: { value: 'Texte fictif' } })
  }
}

// Les gestes offerts, dans l'ordre où un opérateur les ferait : un fichier, un formulaire, un bouton, une case, un choix —
// et ce qui referme en dernier. Les choix après les boutons : changer d'abord la colonne d'un aperçu de relevé le rendait
// illisible, et l'import n'avait plus rien à écrire.
function gestesOfferts(): Element[] {
  const boutons = [...document.querySelectorAll('button:not([disabled])')]
  return [
    ...document.querySelectorAll('input[type="file"]:not([disabled])'),
    ...document.querySelectorAll('form'),
    ...boutons.filter((b) => !REFERMER.test((b.textContent ?? '').trim())),
    ...document.querySelectorAll('input[type="checkbox"]:not([disabled])'),
    ...document.querySelectorAll('select:not([disabled])'),
    ...boutons.filter((b) => REFERMER.test((b.textContent ?? '').trim())),
  ]
}

// En PROFONDEUR : ce que le dernier geste a fait paraître passe avant le reste — l'aperçu d'un fichier et son bouton
// d'import, avant l'onglet voisin qui le ferait disparaître.
function prochainGeste(tentes: WeakSet<Element>, avant: ReadonlySet<Element>): Element | null {
  const offerts = gestesOfferts().filter((el) => !tentes.has(el))
  return offerts.find((el) => !avant.has(el)) ?? offerts[0] ?? null
}

async function tenter(el: Element) {
  if (el instanceof HTMLInputElement && el.type === 'file') fireEvent.change(el, { target: { files: [fichierPour(el)] } })
  else if (el instanceof HTMLSelectElement) {
    const choix = [...el.options].find((o) => o.value && !o.disabled && o.value !== el.value)
    if (choix) fireEvent.change(el, { target: { value: choix.value } })
  } else if (el instanceof HTMLFormElement) fireEvent.submit(el)
  else fireEvent.click(el)
  // Ce que le geste fait paraître (un aperçu lu dans le fichier, un formulaire) paraît avant le geste suivant.
  await laisserPasser(4)
}

// Les écritures parties pendant que rien n'était lu, geste par geste : `geste → écriture, écriture`.
async function ecrituresAvantLecture(ecran: Ecran): Promise<{ montage: string[]; gestes: string[]; leves: string[]; tentes: number; vus: Set<string> }> {
  reinitialiser('retenir')
  etat.lignesUniques = { dossiers: dossier() }
  const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
  render(<>{ecran.rendre()}</>)
  await laisserPasser()
  const ecritures = (depuis: number) => etat.ecritures.slice(depuis).filter((e) => !LECTURES_PAR_FONCTION.has(e) && !LECTURES_PAR_RPC.has(e))
  const montage = ecritures(0)
  const gestes: string[] = []
  const leves: string[] = []
  const tentes = new WeakSet<Element>()
  // Tous les boutons parus, grisés compris : c'est par eux que le plancher sait jusqu'où l'exploration est allée.
  const vus = new Set<string>()
  let nombre = 0
  // Un plafond : un écran qui ferait paraître sans fin de nouveaux gestes ne bloque pas la suite, il échoue.
  // Un même geste, rendu de nouveau (une liste qui se redessine), n'est tenté que trois fois.
  const parNom = new Map<string, number>()
  let presents: ReadonlySet<Element> = new Set(gestesOfferts())
  for (let el = prochainGeste(tentes, presents); el && nombre < 200; el = prochainGeste(tentes, presents)) {
    presents = new Set(gestesOfferts())
    tentes.add(el)
    const nom = nomDuGeste(el)
    const fois = (parNom.get(nom) ?? 0) + 1
    parNom.set(nom, fois)
    if (fois > 3) continue
    nombre++
    remplirLesChamps()
    const avant = etat.ecritures.length
    try {
      await tenter(el)
    } catch (e) {
      // Un geste qui lève sous jsdom (un fichier fictif qu'une bibliothèque ne sait pas lire) : nommé, jamais sauté.
      leves.push(`${nom} → ${String(e).slice(0, 60)}`)
    }
    for (const b of document.querySelectorAll('button')) vus.add(nomDuGeste(b))
    const parties = ecritures(avant)
    if (parties.length > 0) gestes.push(`${nom} → ${parties.join(', ')}`)
  }
  journal.mockRestore()
  expect(nombre, 'un écran qui fait paraître sans fin de nouveaux gestes').toBeLessThan(200)
  return { montage, gestes, leves, tentes: nombre, vus }
}

describe('aucun geste n’écrit avant que ses listes soient lues', () => {
  beforeAll(() => {
    // Les invites répondent oui, le motif d'une règle est fourni : sans quoi le geste s'arrêterait avant d'écrire.
    vi.spyOn(window, 'confirm').mockImplementation(() => true)
    vi.spyOn(window, 'prompt').mockImplementation(() => 'motif fictif')
    vi.spyOn(window, 'alert').mockImplementation(() => {})
    vi.spyOn(window, 'open').mockImplementation(() => null)
    // jsdom n'a pas de presse-papiers, que « Copier » (l'adresse de dépôt d'AccesTab) atteint.
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => {} } })
  })
  afterAll(() => { vi.restoreAllMocks() })

  const bilan = { tentes: 0, ecransTentes: 0, vusDeLaBanque: new Set<string>() }

  it('le mot de passe fictif suit la règle du projet : les créations de compte partent', () => {
    expect(refusDeLaRegle(MOT_DE_PASSE_FICTIF)).toBeNull()
  })

  it('chaque écriture admise désigne un écran monté ici', () => {
    const noms = new Set(ECRANS.map((e) => e.nom))
    expect(ECRITURES_SANS_LISTE.filter((x) => !noms.has(x.ecran))).toEqual([])
  })

  for (const ecran of ECRANS) {
    it(`${ecran.nom} : rien ne s’écrit avant les lectures, sauf ce qui ne dépend d’aucune liste`, async () => {
      const { montage, gestes, leves, tentes, vus } = await ecrituresAvantLecture(ecran)
      bilan.tentes += tentes
      if (tentes > 0) bilan.ecransTentes++
      if (ecran.nom === 'BanqueTab') bilan.vusDeLaBanque = vus
      expect(montage, `une écriture au montage, avant toute lecture${ECRITURES_AU_MONTAGE[ecran.nom] ? ` (${ECRITURES_AU_MONTAGE[ecran.nom].raison})` : ''}`)
        .toEqual(ECRITURES_AU_MONTAGE[ecran.nom]?.ecritures ?? [])
      const leve = GESTES_QUI_LEVENT[ecran.nom]
      expect(leves.map((l) => l.split(' «')[0]), leve ? leve.raison : 'un geste qui lève n’a rien prouvé').toEqual(leve ? [leve.geste] : [])
      const admises = ECRITURES_SANS_LISTE.filter((x) => x.ecran === ecran.nom)
      // Chaque écriture partie est admise, et chaque admise est vue UNE fois : une phrase qui ne correspond plus à rien
      // dit que l'écran a changé, et un geste nouveau qui écrit sans lire se nomme ici.
      const nonAdmises = gestes.filter((g) => !admises.some((a) => g.startsWith(a.geste) && g.endsWith(`→ ${a.ecritures.join(', ')}`)))
      // En une chaîne : le message d'échec nomme alors le geste et ce qu'il a écrit, au lieu d'un « Array(1) ».
      expect(nonAdmises.join('\n'), 'une écriture partie avant toute lecture').toBe('')
      for (const a of admises) {
        expect(gestes.filter((g) => g.startsWith(a.geste)), `${a.geste} (${a.raison})`).toHaveLength(1)
      }
    })
  }

  // PLANCHER : un garde qui ne tenterait rien serait aveugle, pas rassurant. Beaucoup d'écrans n'offrent RIEN avant leurs
  // lectures (un squelette, « Chargement… ») : c'est leur protection, et le plancher se compte sur l'ensemble. Et il doit
  // atteindre le geste qui écrivait un doublon : l'aperçu d'un relevé CSV, et son bouton d'import, grisé.
  it('le garde a tenté assez de gestes, et atteint l’import d’un relevé', () => {
    expect(bilan.tentes).toBeGreaterThanOrEqual(PLANCHER_GESTES)
    expect(bilan.ecransTentes).toBeGreaterThanOrEqual(PLANCHER_ECRANS)
    expect([...bilan.vusDeLaBanque].some((n) => /^button « Importer 2 lignes/.test(n))).toBe(true)
  })
})

// LE PLAN COMPTABLE DU DOSSIER (ligne 43, étape PC3) : aucun onglet ne se monte avant lui — donc aucun geste d'un onglet
// n'écrit, et aucune écriture ne se compose, avant qu'il soit lu. Le dossier, ses exercices validés et ses années
// reviennent ; le plan, retenu, revient le DERNIER. La Vue d'ensemble (l'onglet de l'adresse) se reconnaît à ce qu'elle
// lit et que la page ne lit pas : les échéances de cotisation.
describe('le plan comptable du dossier : aucun onglet, donc aucun geste, avant sa lecture', () => {
  const page = () => ECRANS.find((e) => e.nom === 'DossierDetail')!
  const ONGLET_MONTE = 'cotisations_declarees'
  // Les gestes de l'en-tête que ce garde ne tente pas : la détection de la profession appelle l'API SIRENE, et l'assistant
  // vit hors des onglets (son plan est l'étape PC3b) ; les autres mènent à un onglet, sans rien écrire.
  const HORS_DES_ONGLETS = /Détecter la profession|Assistant/

  beforeAll(() => {
    vi.spyOn(window, 'confirm').mockImplementation(() => true)
    vi.spyOn(window, 'alert').mockImplementation(() => {})
  })
  afterAll(() => { vi.restoreAllMocks() })

  async function monterSansLePlan() {
    reinitialiser('retenir')
    etat.lignesUniques = { dossiers: dossier() }
    etat.toujoursRetenues = new Set(['rpc:plan_du_dossier'])
    render(<>{page().rendre()}</>)
    await laisserPasser()
    await act(async () => { libererTout('vide') })
    await laisserPasser()
  }

  it('DossierDetail : plan retenu, aucun onglet ni geste qui écrive ; revenu, l’onglet se monte et lit', async () => {
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
    await monterSansLePlan()
    expect(etat.demandes.has('rpc:plan_du_dossier'), 'le plan se demande avec le dossier').toBe(true)
    expect(etat.demandes.has(ONGLET_MONTE), 'aucun onglet ne se monte sans le plan').toBe(false)
    expect(document.querySelector('[aria-busy="true"]'), 'la page attend, en squelettes').not.toBeNull()
    let tentes = 0
    for (const el of gestesOfferts().filter((g) => !HORS_DES_ONGLETS.test(nomDuGeste(g)))) {
      remplirLesChamps()
      await tenter(el)
      tentes++
    }
    expect(tentes, 'les gestes de l’en-tête et du parcours ont été tentés').toBeGreaterThan(0)
    expect(etat.ecritures.filter((e) => !LECTURES_PAR_RPC.has(e) && !LECTURES_PAR_FONCTION.has(e)), 'une écriture avant le plan').toEqual([])
    expect(etat.demandes.has(ONGLET_MONTE), 'aucun geste ne monte un onglet sans le plan').toBe(false)

    await act(async () => { libererRetenues() })
    await laisserPasser()
    expect(etat.demandes.has(ONGLET_MONTE), 'le plan revenu, l’onglet se monte et lit').toBe(true)
    journal.mockRestore()
  })

  it('DossierDetail : plan refusé, la page le dit et ne monte aucun onglet', async () => {
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
    await monterSansLePlan()
    await act(async () => { libererTout('refus'); libererRetenues() })
    await laisserPasser()
    expect(document.body.textContent).toMatch(/Le plan comptable de ce dossier n’a pas pu être lu \(plan comptable refusé : lecture refusée par le faux client\)/)
    expect(etat.demandes.has(ONGLET_MONTE)).toBe(false)
    expect(attendEncore(), 'le refus lève l’attente').toBe(false)
    journal.mockRestore()
  })
})

// L'OUVERTURE DU DOSSIER AU COMPTE (23Q2Q2Q1-Q1, voir lib/dossiersOuverts.ts) : comme le plan, aucun onglet ne se monte avant
// elle — un dossier qu'un membre de l'équipe ne lit que par un accès client n'en montrerait que ce qu'un client lit. Le reste
// revient ; l'ouverture, retenue, revient la DERNIÈRE. Refusée, la page le dit et ne monte rien.
describe('l’ouverture du dossier au compte : aucun onglet, donc aucun geste, avant sa lecture', () => {
  const page = () => ECRANS.find((e) => e.nom === 'DossierDetail')!
  const ONGLET_MONTE = 'cotisations_declarees'
  const HORS_DES_ONGLETS = /Détecter la profession|Assistant/

  beforeAll(() => {
    vi.spyOn(window, 'confirm').mockImplementation(() => true)
    vi.spyOn(window, 'alert').mockImplementation(() => {})
  })
  afterAll(() => { vi.restoreAllMocks() })

  async function monterSansLOuverture() {
    reinitialiser('retenir')
    etat.lignesUniques = { dossiers: dossier() }
    etat.toujoursRetenues = new Set(['rpc:admin_du_dossier'])
    render(<>{page().rendre()}</>)
    await laisserPasser()
    await act(async () => { libererTout('vide') })
    await laisserPasser()
  }

  it('DossierDetail : ouverture retenue, aucun onglet ni geste qui écrive ; revenue, l’onglet se monte et lit', async () => {
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
    await monterSansLOuverture()
    expect(etat.demandes.has('rpc:admin_du_dossier'), 'l’ouverture se demande avec le dossier').toBe(true)
    expect(etat.demandes.has('rpc:plan_du_dossier'), 'le plan, lui, est revenu').toBe(true)
    expect(etat.demandes.has(ONGLET_MONTE), 'aucun onglet ne se monte sans l’ouverture').toBe(false)
    expect(document.querySelector('[aria-busy="true"]'), 'la page attend, en squelettes').not.toBeNull()
    let tentes = 0
    for (const el of gestesOfferts().filter((g) => !HORS_DES_ONGLETS.test(nomDuGeste(g)))) {
      remplirLesChamps()
      await tenter(el)
      tentes++
    }
    expect(tentes, 'les gestes de l’en-tête et du parcours ont été tentés').toBeGreaterThan(0)
    expect(etat.ecritures.filter((e) => !LECTURES_PAR_RPC.has(e) && !LECTURES_PAR_FONCTION.has(e)), 'une écriture avant l’ouverture').toEqual([])
    expect(etat.demandes.has(ONGLET_MONTE), 'aucun geste ne monte un onglet sans l’ouverture').toBe(false)

    await act(async () => { libererRetenues() })
    await laisserPasser()
    expect(etat.demandes.has(ONGLET_MONTE), 'l’ouverture revenue, l’onglet se monte et lit').toBe(true)
    journal.mockRestore()
  })

  it('DossierDetail : ouverture refusée, la page le dit et ne monte aucun onglet', async () => {
    const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
    await monterSansLOuverture()
    await act(async () => { libererTout('refus'); libererRetenues() })
    await laisserPasser()
    expect(document.body.textContent).toMatch(/L’ouverture de ce dossier à votre compte n’a pas pu être vérifiée \(lecture refusée par le faux client\)/)
    expect(etat.demandes.has(ONGLET_MONTE)).toBe(false)
    expect(attendEncore(), 'le refus lève l’attente').toBe(false)
    journal.mockRestore()
  })
})

// LES VENTES FACTURÉES (ligne 28.6, chantier EC-Q3, étapes VF3b1 à VF3b3) : la 2035 de Clôture et celle de la revue
// analytique les comptent, la CA3 de l'onglet TVA, la situation intermédiaire, les ratios et le prévisionnel du Financement, et
// la projection et le repère calculé de l'Estimation. Le garde de chaque écran les retient avec le reste ; celui-ci les retient SEULES, tout le reste revenu vide : ni
// formulaire, ni validation, ni revue ne s'offre avant elles, et aucun geste tenté n'écrit. Revenues, l'écran se lève.
describe('les ventes facturées : ni 2035 ni geste avant leur retour', () => {
  const TABLES_DES_VENTES = ['factures_emises', 'facture_lignes', 'encaissements_factures', 'encaissements_factures_taux']
  // Ce qu'une carte écrit sur sa propre lecture, revenue, sans rien tirer des ventes facturées : la case « profession à seuils
  // propres » de l'onglet TVA (SeuilsPropresDeLaFranchise.tsx, sous le drapeau de la préparée 39), cochée après une confirmation.
  const SANS_LES_VENTES: Record<string, string[]> = { TvaTab: ['professions_a_seuils_propres insert'] }

  beforeAll(() => {
    vi.spyOn(window, 'confirm').mockImplementation(() => true)
    vi.spyOn(window, 'prompt').mockImplementation(() => 'motif fictif')
    vi.spyOn(window, 'alert').mockImplementation(() => {})
  })
  afterAll(() => { vi.restoreAllMocks() })

  for (const nom of ['ClotureTab', 'ClotureTab (basculé)', 'RevisionTab', 'TvaTab', 'FinancementTab', 'FinancementTab (basculé)', 'EstimationTab', 'EstimationTab (basculé)']) {
    it(`${nom} : les ventes facturées retenues seules, rien ne s’offre ni ne s’écrit ; revenues, l’attente se lève`, async () => {
      const ecran = ECRANS.find((e) => e.nom === nom)!
      const journal = vi.spyOn(console, 'error').mockImplementation(() => {})
      reinitialiser('retenir')
      etat.lignesUniques = { dossiers: dossier() }
      // A8c : les factures reprises (`factures_importees`, puis la TVA des reprises sur `factures_emises`) se lisent APRÈS
      // les quatre premières lectures, et sont des ventes facturées comme elles : retenues de même.
      etat.toujoursRetenues = new Set([...TABLES_DES_VENTES, 'factures_importees'])
      render(<>{ecran.rendre()}</>)
      await laisserPasser()
      await act(async () => { libererTout('vide') })
      await laisserPasser()
      for (const table of TABLES_DES_VENTES) expect(etat.demandes.has(table), `${table} se demande au montage`).toBe(true)
      expect(attendEncore(), 'l’écran attend les ventes facturées').toBe(true)
      const textes = document.body.textContent ?? ''
      expect(textes).not.toMatch(/Remplir le formulaire officiel|Valider l’exercice|Report sur la déclaration|Aucune 2035 à préparer|Revue analytique/)
      expect(textes).not.toMatch(/CA3 — |Déclaration « néant »|Enregistrer comme déposée|Recalculée aujourd’hui|Aucune déclaration enregistrée/)
      expect(textes).not.toMatch(/Résultat intermédiaire|CAF annuelle estimée|Précharger depuis cette année|CA encaissé à date|CA projeté|Recettes encaissées à ce jour|Recettes projetées|Calculer CA \+ cotisations/)
      for (const el of gestesOfferts()) {
        remplirLesChamps()
        await tenter(el)
      }
      // Ce que l'écran admet sans aucune liste (ECRITURES_SANS_LISTE) — le régime de TVA, une propriété du dossier reçue
      // de la page — ne dépend pas plus des ventes facturées que du reste.
      const admises = new Set([...ECRITURES_SANS_LISTE.filter((x) => x.ecran === nom).flatMap((x) => x.ecritures), ...(SANS_LES_VENTES[nom] ?? [])])
      expect(etat.ecritures.filter((e) => !LECTURES_PAR_RPC.has(e) && !LECTURES_PAR_FONCTION.has(e) && !admises.has(e)), 'une écriture avant les ventes facturées').toEqual([])
      await act(async () => { libererRetenues() })
      await laisserPasser()
      // La seconde vague (A8c) : les factures reprises, demandées une fois les quatre revenues ; l'écran attend encore.
      expect(etat.demandes.has('factures_importees'), 'les factures reprises se demandent après les ventes').toBe(true)
      expect(attendEncore(), 'l’écran attend les factures reprises').toBe(true)
      expect(etat.ecritures.filter((e) => !LECTURES_PAR_RPC.has(e) && !LECTURES_PAR_FONCTION.has(e) && !admises.has(e)), 'une écriture avant les factures reprises').toEqual([])
      await act(async () => { libererRetenues() })
      await laisserPasser()
      expect(attendEncore(), 'revenues, l’attente se lève').toBe(false)
      journal.mockRestore()
    })
  }
})
