import { Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Link, NavLink, Outlet, useLocation, useMatch, useNavigate, useNavigationType } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import LimiteDuChargement from './LimiteDuChargement'
import { useTheme } from '../lib/theme'
import { useCabinetBranding } from '../lib/branding'
import { nomDeLaCoque } from '../lib/nomDeLaCoque'
import { useListeDossiers } from '../lib/listeDossiers'
import { useDroitsAffiches } from '../context/OptionsDuCabinetContext'
import { useModulesOuverts } from '../context/ModulesOuverts'
import { ModulesDuDossier } from '../context/ModulesDuDossier'
import { FournisseurDuModeDuDossier, useModeDuDossierOuvert } from '../context/ModeDuDossierOuvert'
import { MOTS_DU_REFUS, routeDuClientOuverte, type RouteDeLEspaceClient } from '../lib/modulesDuCabinet'
import { mesVentesOuvertes } from '../lib/espaceVentesDrapeau'
import { VENTES_DU_CLIENT_EXPORTEES } from '../lib/encaissementsFacturesDrapeau'
import { maBanqueOuverte } from '../lib/banqueClientDrapeau'
import { monAnalyseOuverte } from '../lib/analyseClientDrapeau'
import { maTresorerieOuverte, TRESORERIE_A_90_JOURS_OFFERTE } from '../lib/tresorerieClientDrapeau'
import { CAISSE_DU_CLIENT_EXPORTEE, maCaisseOuverte } from '../lib/caisseClientDrapeau'
import { mesComptesOuverts, SITUATIONS_PUBLIEES_EXPORTEES } from '../lib/situationsPublieesDrapeau'
import { COUVERTURE_EXPORTEE, simulationOuverte } from '../lib/couvertureReleve'
import { DOCUMENTS_ET_DEMANDES_PREVUS } from '../lib/documentsEtDemandes'
import { mesDemandesOuvertes, mesDocumentsOuverts } from '../lib/documentsEtDemandesVueDrapeau'
import { lettresDuClientOuvertes, lettresDuClientPrevues } from '../lib/lettresDuClientDrapeau'
import { ACHATS_DU_CLIENT_PREVUS } from '../lib/achatsClient'
import { mesAchatsOuverts } from '../lib/achatsClientVueDrapeau'
import { entreesDeLaBarreDuBas } from '../lib/barreDuBasDuClient'
import { NOTES_DE_FRAIS_PREVUES } from '../lib/notesDeFraisDrapeau'
import { mesNotesDeFraisOuvertes } from '../lib/notesDeFraisVueDrapeau'
import { LECTURES_DU_CLIENT_RESSERREES } from '../lib/caseDossier'
import { litLeDossierEntier } from '../lib/lecturesDuClient'
import {
  IconAccueil, IconApparence, IconBanque, IconBilan, IconCaisse, IconChecklist, IconComptesMaster, IconDocuments, IconDossiers, IconEcheancier,
  IconEcritures, IconEquipe, IconEstimation, IconFactures, IconStatistiques, IconTresorerie,
  IconInformations, IconCadenas, IconLogout, IconMoon, IconPanneauLateral, IconPieces, IconPlus, IconPlusOptions,
  IconPrecedent, IconRecherche, IconSun, IconVirements,
} from './icons'
import Avatar from './widgets/Avatar'
import BarreDossiers from './BarreDossiers'
import BoutonInstallation from './BoutonInstallation'
import { EmplacementPanneauDroit, FournisseurPanneauDroit } from './PanneauDroit'
import PoigneeRedimensionnement from './PoigneeRedimensionnement'
import { usePanneauDroitContexte } from '../lib/panneauDroit'
import { NOM_DU_PRODUIT } from '../lib/identiteDuProduit'
import {
  CLE_LARGEUR_BARRE, CLE_LARGEUR_PANNEAU, LARGEUR_BARRE, LARGEUR_BARRE_REDUITE, LARGEUR_PANNEAU, bornesBarre, bornesPanneau,
  largeurBarre, largeurPanneau, lireLargeur, retenirLargeur,
} from '../lib/largeurVolets'
import {
  dossierDeLOngletAffiche, HISTORIQUE_VIDE, libelleDuRetour, memeEmplacement, noterNavigation, retourPossible,
} from '../lib/historiqueNavigation'

// Barre latérale déployée ou réduite à ses icônes — préférence d'affichage de ce navigateur, pas un
// champ en base : même statut que le thème (voir lib/theme.ts).
const CLE_BARRE_REDUITE = 'jd-precompta-barre-reduite'

function lireBarreReduite(): boolean {
  try {
    return localStorage.getItem(CLE_BARRE_REDUITE) === '1'
  } catch {
    // Stockage indisponible (navigation privée, réglages du navigateur) : la barre s'ouvre déployée.
    return false
  }
}

function retenirBarreReduite(reduite: boolean) {
  try {
    localStorage.setItem(CLE_BARRE_REDUITE, reduite ? '1' : '0')
  } catch {
    // Préférence non retenue : elle vaut pour cette visite, rien de plus.
  }
}

// La largeur de la fenêtre, relue quand elle change : les bornes des volets en dépendent (lib/largeurVolets.ts).
function abonnerFenetre(avertir: () => void) {
  window.addEventListener('resize', avertir)
  return () => window.removeEventListener('resize', avertir)
}
function useLargeurFenetre(): number {
  return useSyncExternalStore(abonnerFenetre, () => window.innerWidth, () => 1440)
}

// Le volet de droite a-t-il un contenu ? C'est `:empty` qui l'affiche ou le retire (index.css), pas un état React :
// sa poignée doit le suivre, sans quoi elle resterait seule au bord de l'écran — un dossier qu'on referme emporte
// l'assistant, et l'occupant, lui, reste retenu. On regarde donc ce que l'emplacement contient.
function useContenuPresent(element: HTMLElement | null): boolean {
  const abonner = useCallback((avertir: () => void) => {
    if (!element) return () => {}
    const observateur = new MutationObserver(avertir)
    observateur.observe(element, { childList: true })
    return () => observateur.disconnect()
  }, [element])
  return useSyncExternalStore(abonner, () => element?.hasChildNodes() ?? false, () => false)
}

// Coque de l'application, sur ordinateur en trois volets à la manière des applications récentes :
// une barre latérale (navigation, dossiers, compte), le travail au centre dans un panneau posé sur le
// fond, et un panneau contextuel à droite (voir components/PanneauDroit.tsx), qui n'existe que tant
// qu'un écran y affiche quelque chose. Sur mobile rien ne change : barre du haut, navigation fixée en
// bas (voir index.css) ; les éléments propres à l'ordinateur y sont masqués.
//
// Le fournisseur du panneau de droite enveloppe TOUTE la coque : ce qui ouvre le volet vit dans le
// panneau central (l'en-tête d'un dossier), et le volet à côté de lui. Celui du mode du dossier ouvert de même : la page du
// dossier le publie, la barre latérale le lit (LIB-Q4 (A), context/ModeDuDossierOuvert.tsx).
export default function Layout() {
  return (
    <FournisseurPanneauDroit>
      <FournisseurDuModeDuDossier>
        <Coque />
      </FournisseurDuModeDuDossier>
    </FournisseurPanneauDroit>
  )
}

function Coque() {
  const { session, role, isSuperAdmin, superAdminIllisible, estChef, mesSocietes, dossierActifId, setDossierActifId, signOut } = useAuth()
  // LES MODULES DU CABINET (conception 56, OPT3) : une entrée d'un module fermé ne s'affiche pas, comme sa route (App.tsx) ;
  // les cases de l'accès, masquées par leur module, avant les prédicats d'hier. Le drapeau baissé : tout ouvert, sans lecture.
  const modules = useModulesOuverts()
  const droits = useDroitsAffiches()
  const ouverte = (route: RouteDeLEspaceClient) => role === 'client' && routeDuClientOuverte(route, modules.ouverts)
  // « Mes ventes » (espace client, étape P4a) n'existe que si la société AFFICHÉE porte la case « Ventes », comme sa route
  // (App.tsx). `?? {}` : une doublure de contexte sans droits n'en accorde aucun (seul `true` accorde, lib/droitsAcces.ts).
  const mesVentes = ouverte('/mes-ventes')
    && mesVentesOuvertes(VENTES_DU_CLIENT_EXPORTEES, droits.ventes)
  // « Ma banque » (étape P9) : de même, avec la case « Banque » sur la société affichée, comme sa route.
  const maBanque = ouverte('/ma-banque')
    && maBanqueOuverte(COUVERTURE_EXPORTEE, droits.banque)
  // « Ma caisse » (ligne 26.6, étape C12a) : de même, avec la case « Caisse » sur la société affichée, comme sa route.
  const maCaisse = ouverte('/ma-caisse')
    && maCaisseOuverte(CAISSE_DU_CLIENT_EXPORTEE, droits.caisse)
  // « Mes comptes » (ligne 51.5, étape C4b) : de même, avec la case « Comptes » sur la société affichée, comme sa route.
  const mesComptes = ouverte('/mes-comptes')
    && mesComptesOuverts(SITUATIONS_PUBLIEES_EXPORTEES, droits.comptes)
  // « Mes documents » (ligne 51.5, étape B3a) : de même, avec la case « Documents » ; « Mes demandes », à tout accès client.
  const mesDocuments = ouverte('/mes-documents')
    && mesDocumentsOuverts(DOCUMENTS_ET_DEMANDES_PREVUS, droits.documents)
  // B6b, seconde partie (conception 61, § 6.6) : « Mes demandes », « Mon échéancier » et « Mes informations » ne lisent que ce
  // que B6c ferme sans la case « Dossier » — leurs entrées s'effacent pour un tel accès (la route, elle, le dit : App.tsx).
  // Le drapeau baissé, `dossierEntier` est vrai : les entrées d'hier.
  const dossierEntier = litLeDossierEntier(LECTURES_DU_CLIENT_RESSERREES, droits.dossier)
  const mesDemandes = ouverte('/mes-demandes') && mesDemandesOuvertes(DOCUMENTS_ET_DEMANDES_PREVUS) && dossierEntier
  // « Mes lettres de mission » (ligne 47, étape LM6) : avec sa migration et la case « Documents ».
  const mesLettres = ouverte('/mes-lettres-de-mission')
    && lettresDuClientOuvertes(lettresDuClientPrevues(), droits.documents)
  // « Mes achats » (ligne 51.5, étape B5) : de même, avec la case « Achats » sur la société affichée, comme sa route.
  const mesAchats = ouverte('/mes-achats')
    && mesAchatsOuverts(ACHATS_DU_CLIENT_PREVUS, droits.achats)
  // « Mes notes de frais » (ligne 51.5, étape B8) : de même, avec la case « Notes de frais » ou « Achats » (B8-Q1) sur la
  // société affichée, comme sa route.
  const mesNotesDeFrais = ouverte('/mes-notes-de-frais')
    && mesNotesDeFraisOuvertes(NOTES_DE_FRAIS_PREVUES, droits)
  // « Ma trésorerie » (ligne 51.5, étape C8) : derrière son drapeau, quand « Ma banque » s'offre, comme sa route.
  const maTresorerie = ouverte('/ma-tresorerie') && maTresorerieOuverte(TRESORERIE_A_90_JOURS_OFFERTE, maBanque)
  const libelleRole = role === 'client' ? 'Client' : isSuperAdmin ? 'Super-admin' : estChef ? 'Chef de cabinet' : 'Comptable'
  const { theme, toggleTheme } = useTheme()
  const emplacement = useLocation()
  const { pathname } = emplacement

  // LE BOUTON « RETOUR » (demande du cabinet du 16/11/2026, lib/historiqueNavigation.ts) : les emplacements VISITÉS
  // depuis le montage de la coque, notés pendant le rendu quand la clé de l'entrée change — comme `cheminPrecedent`
  // plus bas, sans effet qui ferait un second rendu. Une connexion remonte la coque : l'historique repart vide. Le retour
  // passe par la même porte que la barre latérale et le bouton du navigateur, un changement d'adresse : la garde de
  // sortie du panneau de droite (`useGardePanneau`) ne le retient pas plus qu'elle ne retient la barre — `HashRouter`
  // n'a pas de bloqueur de navigation.
  const typeDeNavigation = useNavigationType()
  const navigate = useNavigate()
  const cheminAffiche = emplacement.pathname + emplacement.search
  const ici = { cle: emplacement.key, chemin: cheminAffiche }
  const [historique, setHistorique] = useState(() => noterNavigation(HISTORIQUE_VIDE, typeDeNavigation, ici))
  if (!memeEmplacement(historique.entrees[historique.position], ici)) {
    setHistorique(noterNavigation(historique, typeDeNavigation, ici))
  }
  const retour = retourPossible(historique)
  // Le mode que la page du dossier affiché a publié (LIB-Q4 (A)) : « Retour à Situation de clôture » en trésorerie. Lu pour CE
  // dossier seulement ; le retour ne nomme un onglet que du même dossier (lib/historiqueNavigation.ts).
  const dossierAffiche = dossierDeLOngletAffiche(cheminAffiche)
  const modeAffiche = useModeDuDossierOuvert(dossierAffiche)
  const modePublie = dossierAffiche !== null && modeAffiche !== null ? { dossierId: dossierAffiche, mode: modeAffiche } : null
  // Un second clic avant que l'adresse ait changé reculerait d'un écran de trop : un seul retour par emplacement.
  // L'adresse changée (par ce retour, la barre ou le navigateur), le bouton sert de nouveau.
  const retourDemandeDepuis = useRef<string | null>(null)
  const signatureIci = `${emplacement.key} ${cheminAffiche}`
  useEffect(() => { retourDemandeDepuis.current = null }, [signatureIci])
  function revenir() {
    if (!retour || retourDemandeDepuis.current === signatureIci) return
    retourDemandeDepuis.current = signatureIci
    navigate(-retour.pas)
  }
  // Deux places, une seule visible à chaque largeur (index.css) : la barre du haut du téléphone, la tête du panneau
  // central de l'ordinateur.
  function boutonRetour(place: 'barre-haut' | 'panneau') {
    if (!retour || !libelleRetour) return null
    return (
      <button
        type="button"
        className={`bouton-retour bouton-retour-${place}`}
        onClick={revenir}
        aria-label={libelleRetour}
        title={libelleRetour}
      >
        <IconPrecedent width={16} height={16} />
        <span className="bouton-retour-libelle">Retour</span>
      </button>
    )
  }
  // LES ENTRÉES DU CLIENT, dans l'ordre de la barre latérale, chacune sous la garde de sa route (App.tsx) et de sa case.
  // « Mes documents », « Mes lettres de mission », « Mes achats », « Mes notes de frais », « Mes demandes » et « Ma trésorerie »
  // n'ont jamais été dans la barre du bas du téléphone ; depuis MOB-Q1 (A), seules quatre entrées y restent
  // (`entreesDeLaBarreDuBas`) : l'accueil, les pièces, et les deux premières ouvertes parmi les ventes, la banque, la caisse et
  // les comptes. « Mon analyse » (étape B9a) : avec « Mes ventes » ou « Ma banque », comme sa route (lib/analyseClient.ts).
  // « Mon échéancier » et « Mes informations » (C1) : à tout accès qui lit le dossier entier.
  const entreesDuClient: { to: string; titre: string; court: string; icone: ReactNode }[] = role !== 'client' ? [] : [
    { to: '/accueil', titre: 'Accueil', court: 'Accueil', icone: <IconAccueil width={18} height={18} />, ouverte: true },
    { to: '/mes-pieces', titre: 'Mes pièces', court: 'Pièces', icone: <IconPieces width={18} height={18} />, ouverte: true },
    { to: '/mes-ventes', titre: 'Mes ventes', court: 'Ventes', icone: <IconFactures width={18} height={18} />, ouverte: mesVentes },
    { to: '/ma-banque', titre: 'Ma banque', court: 'Banque', icone: <IconBanque width={18} height={18} />, ouverte: maBanque },
    { to: '/ma-caisse', titre: 'Ma caisse', court: 'Caisse', icone: <IconCaisse width={18} height={18} />, ouverte: maCaisse },
    { to: '/mes-comptes', titre: 'Mes comptes', court: 'Comptes', icone: <IconBilan width={18} height={18} />, ouverte: mesComptes },
    { to: '/mes-documents', titre: 'Mes documents', court: 'Docs', icone: <IconDocuments width={18} height={18} />, ouverte: mesDocuments },
    { to: '/mes-lettres-de-mission', titre: 'Mes lettres de mission', court: 'Lettres', icone: <IconDocuments width={18} height={18} />, ouverte: mesLettres },
    { to: '/mes-achats', titre: 'Mes achats', court: 'Achats', icone: <IconVirements width={18} height={18} />, ouverte: mesAchats },
    { to: '/mes-notes-de-frais', titre: 'Mes notes de frais', court: 'Frais', icone: <IconEcritures width={18} height={18} />, ouverte: mesNotesDeFrais },
    { to: '/mes-demandes', titre: 'Mes demandes', court: 'Demandes', icone: <IconChecklist width={18} height={18} />, ouverte: mesDemandes },
    { to: '/mon-analyse', titre: 'Mon analyse', court: 'Analyse', icone: <IconStatistiques width={18} height={18} />, ouverte: ouverte('/mon-analyse') && monAnalyseOuverte(mesVentes, maBanque) },
    { to: '/ma-tresorerie', titre: 'Ma trésorerie', court: 'Trésorerie', icone: <IconTresorerie width={18} height={18} />, ouverte: maTresorerie },
    { to: '/mon-echeancier', titre: 'Mon échéancier', court: 'Échéances', icone: <IconEcheancier width={18} height={18} />, ouverte: dossierEntier },
    { to: '/mes-informations', titre: 'Mes informations', court: 'Infos', icone: <IconInformations width={18} height={18} />, ouverte: dossierEntier },
    // SIM-Q1 (A) : sans « Banque », l'écran ne fait que le dire — l'entrée s'efface ; la route garde son explication.
    { to: '/ma-simulation', titre: 'Ma simulation', court: 'Simu', icone: <IconEstimation width={18} height={18} />, ouverte: ouverte('/ma-simulation') && simulationOuverte(COUVERTURE_EXPORTEE, droits.banque) },
  ].filter((e) => e.ouverte)
  const barreDuBas = entreesDeLaBarreDuBas(entreesDuClient.map((e) => e.to))
  // Le nom du retour, une fois les écrans ouverts de la société AFFICHÉE connus : un écran du client fermé pour elle ne se nomme
  // pas (coque#2, lib/historiqueNavigation.ts) ; au cabinet, aucun filtre.
  const libelleRetour = retour
    ? libelleDuRetour(cheminAffiche, retour, modePublie, role === 'client' ? new Set(entreesDuClient.map((e) => e.to)) : null)
    : null

  // Les entrées du menu du compte, les MÊMES dans le menu du bas de la barre (ordinateur) et dans le
  // menu « … » (téléphone) : les écrire deux fois, c'est attendre le jour où l'un gagne une entrée que
  // l'autre n'a pas. L'apparence du cabinet est réservée au chef, comme sa page ; l'installation
  // s'efface d'elle-même là où elle n'a pas de sens (voir BoutonInstallation). Elle s'installe sous le
  // nom que montre la barre — celui du cabinet quand il a son logo (voir lib/manifesteCabinet.ts).
  function entreesDuCompte(fermer: () => void) {
    return (
      <>
        {role === 'cabinet' && estChef && (
          <NavLink to="/apparence" className={({ isActive }) => `nav-menu-item${isActive ? ' active' : ''}`} onClick={fermer}>
            <IconApparence width={16} height={16} />
            Apparence
          </NavLink>
        )}
        {/* Le second facteur du compte (ligne 51.5, étape C7) : au cabinet comme au client, la même page. */}
        <NavLink to="/securite" className={({ isActive }) => `nav-menu-item${isActive ? ' active' : ''}`} onClick={fermer}>
          <IconCadenas width={16} height={16} />
          Sécurité du compte
        </NavLink>
        {/* Les composants de tiers servis avec l'application et leurs licences (HEIC-Q4) : aux deux espaces, la même page. */}
        <NavLink to="/licences-des-composants" className={({ isActive }) => `nav-menu-item${isActive ? ' active' : ''}`} onClick={fermer}>
          <IconDocuments width={16} height={16} />
          Licences des composants
        </NavLink>
        <BoutonInstallation nomApplication={branding?.logoUrl ? branding.nom : NOM_DU_PRODUIT} fermerMenu={fermer} />
        <button type="button" className="nav-menu-item" onClick={() => { toggleTheme(); fermer() }}>
          {theme === 'dark' ? <IconSun width={16} height={16} /> : <IconMoon width={16} height={16} />}
          {theme === 'dark' ? 'Mode clair' : 'Mode sombre'}
        </button>
        <button type="button" className="nav-menu-item" onClick={() => { fermer(); signOut() }}>
          <IconLogout width={16} height={16} />
          Déconnexion
        </button>
      </>
    )
  }
  // Charte graphique du cabinet (voir lib/branding.ts, CabinetBrandingPage) — appliquée ici pour
  // comptables et clients à la fois, puisque les deux passent par ce même Layout. branding reste null
  // (repli sur le logo/couleur JD Precompta par défaut) pour un cabinet qui n'a rien configuré.
  const branding = useCabinetBranding()
  const nomDeLaBarre = nomDeLaCoque(role, branding)
  // Sur l'accueil du client, les grosses tuiles (Prendre une photo, Mes pièces, Mes informations, Ma simulation)
  // font déjà office de navigation : sur téléphone, la barre du bas les doublerait et encombrerait l'écran, et
  // index.css la cache (`app-nav-accueil-client`, sous la requête qui fait de la barre latérale une barre du haut).
  // Sur ordinateur la barre latérale est une colonne de la coque : sans les entrées du client, elle s'y affichait
  // vide. D'où une classe et non un rendu conditionnel — la même `<nav>` reste dans le DOM (une seule, voir
  // CLAUDE.md), et c'est la largeur qui décide de ce qu'elle montre.
  const accueilClient = role === 'client' && pathname === '/accueil'

  // À l'intérieur d'un dossier, DossierParcours affiche déjà sa propre barre d'onglets fixée en bas
  // sur mobile (voir index.css) — garder aussi celle-ci en bas empilerait deux barres fixes l'une sur
  // l'autre. On la masque donc uniquement là (voir .app-nav-en-dossier dans la media query mobile) —
  // le lien "← Tableau de bord" en haut de DossierDetail reste le chemin de retour vers cette nav.
  const dansUnDossier = pathname !== '/dossiers' && pathname.startsWith('/dossiers/')

  // Le dossier ouvert et son écran, lus dans l'URL : cette coque est la route PARENTE du dossier, elle
  // ne reçoit pas ses paramètres — `useMatch` les relit sur le chemin courant.
  const correspondance = useMatch('/dossiers/:id/*')
  const idOuvert = correspondance?.params.id ?? null
  const ongletOuvert = correspondance?.params['*'] || null

  const [reduite, setReduite] = useState(lireBarreReduite)
  const [recherche, setRecherche] = useState('')

  // LA LARGEUR DES VOLETS (lib/largeurVolets.ts) : celle que l'opérateur a choisie — nulle tant qu'il n'a rien
  // choisi —, ramenée aux bornes de la fenêtre d'aujourd'hui. Elle passe à la coque par deux variables CSS, que la
  // barre et le volet lisent sur ordinateur ; le téléphone garde sa propre mise en page et ne les lit pas.
  const fenetre = useLargeurFenetre()
  const [barreVoulue, setBarreVoulue] = useState(() => lireLargeur(CLE_LARGEUR_BARRE, LARGEUR_BARRE))
  const [panneauVoulu, setPanneauVoulu] = useState(() => lireLargeur(CLE_LARGEUR_PANNEAU, LARGEUR_PANNEAU))
  const [glisse, setGlisse] = useState(false)
  const barre = largeurBarre(barreVoulue, fenetre)
  const barreAffichee = reduite ? LARGEUR_BARRE_REDUITE : barre
  const panneau = largeurPanneau(panneauVoulu, fenetre, barreAffichee)
  const { cible: emplacementPanneau } = usePanneauDroitContexte()
  const panneauRempli = useContenuPresent(emplacementPanneau)
  const styleCoque = { '--largeur-barre': `${barre}px`, '--largeur-panneau': `${panneau}px` } as CSSProperties
  const rechercheRef = useRef<HTMLInputElement>(null)

  // Quand relire la liste des dossiers (voir lib/listeDossiers.ts) — décidé PENDANT le rendu, en
  // comparant au rendu précédent, plutôt que dans un effet qui relancerait aussitôt un second rendu.
  // Deux occasions : revenir au tableau de bord, où aboutissent la suppression d'un dossier et ses
  // autres parcours ; et ouvrir un dossier que la liste ne connaît pas (créé ou restauré ailleurs).
  // Chaque identifiant inconnu ne déclenche qu'UNE relecture : un dossier qu'une liste incomplète ne
  // contient pas ne doit pas faire relire en boucle.
  const [cheminPrecedent, setCheminPrecedent] = useState(pathname)
  const [relecture, setRelecture] = useState(0)
  const [idCherche, setIdCherche] = useState<string | null>(null)
  if (pathname !== cheminPrecedent) {
    setCheminPrecedent(pathname)
    if (pathname === '/dossiers') setRelecture((r) => r + 1)
  }
  // Le compte connecté, côté cabinet seulement : la liste ne garde que les dossiers que le cabinet lui ouvre (23Q2Q2Q1-Q1).
  const liste = useListeDossiers(role === 'cabinet' ? session?.user.id ?? null : null, relecture)
  if (
    role === 'cabinet' && idOuvert && idOuvert !== idCherche && !liste.chargement
    && !liste.dossiers.some((d) => d.id === idOuvert)
  ) {
    setIdCherche(idOuvert)
    setRelecture((r) => r + 1)
  }

  // Deux menus de compte : le « … » de la barre du haut sur mobile, et celui qui s'ouvre sur le bloc
  // utilisateur en bas de la barre latérale sur ordinateur. Chacun se ferme au clic ailleurs.
  const [menuOuvert, setMenuOuvert] = useState(false)
  const [menuCompte, setMenuCompte] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const compteRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    function surClicExterieur(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOuvert(false)
      if (compteRef.current && !compteRef.current.contains(e.target as Node)) setMenuCompte(false)
    }
    document.addEventListener('mousedown', surClicExterieur)
    return () => document.removeEventListener('mousedown', surClicExterieur)
  }, [])

  function basculerBarre() {
    const suivante = !reduite
    setReduite(suivante)
    retenirBarreReduite(suivante)
  }

  // La recherche n'existe que dans la barre déployée : la loupe de la barre réduite la déploie d'abord,
  // de façon SYNCHRONE, pour que le champ soit monté au moment où il reçoit le focus.
  function chercherDepuisLaBarreReduite() {
    flushSync(() => setReduite(false))
    retenirBarreReduite(false)
    rechercheRef.current?.focus()
  }

  const email = session?.user.email ?? null

  return (
    // Dans un dossier, côté cabinet, la barre latérale et la page du dossier suivent les modules du cabinet DU DOSSIER, lus une
    // fois pour les deux (OPT3-Q1 (A), context/ModulesDuDossier.tsx) ; la coque elle-même (`modules`, lu au-dessus) garde ceux du
    // cabinet du compte.
    <ModulesDuDossier dossierId={role === 'cabinet' ? idOuvert : null}>
    <div className={`app-shell${reduite ? ' barre-reduite' : ''}${glisse ? ' redimensionnement' : ''}`} style={styleCoque}>
      <aside className="sidebar" id="barre-laterale">
        {boutonRetour('barre-haut')}
        <div className="logo">
          {branding?.logoUrl ? (
            <img src={branding.logoUrl} alt={branding.nom} className="brand-logo" />
          ) : (
            <span className="brand-mark">JD</span>
          )}
          {/* Le nom du cabinet dès qu'il est lu, côté cabinet ; la marque de l'application avant, et pour le client sans logo
              (NEUF3-Q4 (A), lib/nomDeLaCoque.ts). Long, il se coupe en points de suspension ; le titre le porte entier. */}
          <span className="logo-nom" title={nomDeLaBarre}>{nomDeLaBarre}</span>
          <button
            type="button"
            className="barre-replier"
            onClick={basculerBarre}
            aria-expanded={!reduite}
            aria-label={reduite ? 'Déployer la barre latérale' : 'Réduire la barre latérale'}
            title={reduite ? 'Déployer la barre latérale' : 'Réduire la barre latérale'}
          >
            <IconPanneauLateral width={18} height={18} />
          </button>
        </div>

        {/* Au chef seul (`estChef` comprend le super-administrateur) : la base ne laisse créer un dossier qu'à lui
            (`dossiers_write`, `est_chef_du_cabinet`), et tant que le rôle n'est pas lu `estChef` est faux — jamais offert d'avance
            à un membre de l'équipe (relecture adverse du 12/12/2026). */}
        {role === 'cabinet' && estChef && (
          <Link to="/dossiers?nouveau=1" className="barre-nouveau" title="Nouveau dossier">
            <span className="barre-nouveau-pastille"><IconPlus width={15} height={15} strokeWidth={2.4} /></span>
            <span className="barre-libelle">Nouveau dossier</span>
          </Link>
        )}
        {role === 'cabinet' && !reduite && (
          <label className="barre-recherche">
            <IconRecherche width={16} height={16} />
            <input
              ref={rechercheRef}
              type="search"
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
              placeholder="Rechercher un dossier"
              aria-label="Rechercher un dossier"
            />
          </label>
        )}
        {role === 'cabinet' && reduite && (
          <button
            type="button"
            className="barre-bouton-rail"
            onClick={chercherDepuisLaBarreReduite}
            aria-label="Rechercher un dossier"
            title="Rechercher un dossier"
          >
            <IconRecherche width={18} height={18} />
          </button>
        )}

        <nav className={dansUnDossier ? 'app-nav-en-dossier' : accueilClient ? 'app-nav-accueil-client' : undefined}>
          {role === 'cabinet' && (
            // `end` : dans un dossier, c'est le dossier qui est mis en avant dans la barre, pas le
            // tableau de bord qui y mène.
            <NavLink to="/dossiers" end title="Tableau de bord" className={({ isActive }) => (isActive ? 'active' : '')}>
              <IconDossiers width={18} height={18} />
              <span className="nav-label-full">Tableau de bord</span>
              <span className="nav-label-court">Dossiers</span>
            </NavLink>
          )}
          {role === 'cabinet' && estChef && (
            <NavLink to="/equipe" title="Équipe" className={({ isActive }) => (isActive ? 'active' : '')}>
              <IconEquipe width={18} height={18} />
              <span className="nav-label-full">Équipe</span>
              <span className="nav-label-court">Équipe</span>
            </NavLink>
          )}
          {role === 'cabinet' && isSuperAdmin && (
            <NavLink to="/comptes-master" title="Comptes master" className={({ isActive }) => (isActive ? 'active' : '')}>
              <IconComptesMaster width={18} height={18} />
              <span className="nav-label-full">Comptes master</span>
              <span className="nav-label-court">Comptes</span>
            </NavLink>
          )}
          {/* Les entrées du client, écrites une fois (`entreesDuClient`). Sur téléphone, la barre du bas n'en porte que quatre
              (MOB-Q1 (A), lib/barreDuBasDuClient.ts) : les autres y portent `nav-hors-barre-du-bas` (index.css) et vivent dans le
              menu « … » de la barre du haut, et dans les tuiles de l'accueil (ClientHome). Sur ordinateur, toutes restent ici. */}
          {role === 'client' && entreesDuClient.map((e) => (
            <NavLink key={e.to} to={e.to} title={e.titre}
              className={({ isActive }) => [barreDuBas.has(e.to) ? null : 'nav-hors-barre-du-bas', isActive ? 'active' : null].filter(Boolean).join(' ')}>
              {e.icone}
              <span className="nav-label-full">{e.titre}</span>
              <span className="nav-label-court">{e.court}</span>
            </NavLink>
          ))}
        </nav>

        {role === 'cabinet' && (
          <BarreDossiers
            dossiers={liste.dossiers}
            dossiersDuCabinet={liste.designes}
            motifDesignation={liste.motifDesignation}
            chargement={liste.chargement}
            motif={liste.motif}
            recherche={recherche}
            dossierOuvertId={idOuvert}
            ongletActif={ongletOuvert}
            reduite={reduite}
          />
        )}

        {/* Qui est connecté, en bas de la barre latérale (ordinateur seulement — sur mobile la barre
            du haut n'a pas la place ; le menu "…" porte les mêmes entrées). Un clic ouvre le menu du
            compte : apparence du cabinet, installation, thème et déconnexion, rangés là plutôt qu'en
            boutons permanents. */}
        {email && (
          <div className="sidebar-user" ref={compteRef}>
            <button
              type="button"
              className="barre-compte"
              onClick={() => setMenuCompte((v) => !v)}
              aria-expanded={menuCompte}
              aria-label={`Compte de ${email}`}
              title={email}
            >
              <Avatar nom={email.split('@')[0].replace(/[._-]+/g, ' ')} taille={32} />
              <span className="sidebar-user-texte barre-libelle">
                <span className="sidebar-user-nom">{email}</span>
                <span className="sidebar-user-role">{libelleRole}</span>
              </span>
            </button>
            {menuCompte && (
              <div className="options-menu options-menu-compte">
                {entreesDuCompte(() => setMenuCompte(false))}
              </div>
            )}
          </div>
        )}

        <div className="sidebar-actions-mobile" ref={menuRef}>
          <button
            type="button"
            className="theme-toggle"
            onClick={() => setMenuOuvert((v) => !v)}
            aria-label="Plus d'options"
            aria-expanded={menuOuvert}
          >
            <IconPlusOptions width={16} height={16} />
          </button>
          {menuOuvert && (
            <div className="options-menu">
              {/* Qui est connecté, côté cabinet : la barre latérale de l'ordinateur le dit, la barre du haut du téléphone n'a pas la place. */}
              {role === 'cabinet' && email && (
                <div className="options-menu-identite">
                  <span className="courriel">{email}</span>
                  <span className="muted">{libelleRole}</span>
                </div>
              )}
              {/* MOB-Q1 (A) : sur téléphone, les entrées du client que la barre du bas ne porte pas, avant celles du compte. */}
              {entreesDuClient.filter((e) => !barreDuBas.has(e.to)).map((e) => (
                <NavLink key={e.to} to={e.to} className={({ isActive }) => `nav-menu-item${isActive ? ' active' : ''}`}
                  onClick={() => setMenuOuvert(false)}>
                  {e.icone}
                  {e.titre}
                </NavLink>
              ))}
              {entreesDuCompte(() => setMenuOuvert(false))}
            </div>
          )}
        </div>

        {/* Le bord droit de la barre déployée, qu'on glisse pour l'élargir ou la rétrécir (ordinateur seulement :
            index.css la masque sur téléphone). Réduite à ses icônes, la barre n'a pas de largeur à choisir. */}
        {!reduite && (
          <PoigneeRedimensionnement
            libelle="Largeur de la barre latérale"
            controle="barre-laterale"
            sens={1}
            largeur={barre}
            bornes={bornesBarre(fenetre)}
            onLargeur={setBarreVoulue}
            onRetenir={(l) => retenirLargeur(CLE_LARGEUR_BARRE, l)}
            onOrigine={() => { setBarreVoulue(null); retenirLargeur(CLE_LARGEUR_BARRE, null) }}
            onGlisse={setGlisse}
            className="poignee-barre"
          />
        )}
      </aside>
      <main className="main">
        <div className="main-contenu">
          {boutonRetour('panneau')}
          {/* Sélecteur de société — un client avec plusieurs dossiers (plusieurs sociétés suivies par
              le même cabinet) n'en voyait jusqu'ici que le premier : dossierIds[0] était utilisé partout
              côté client sans jamais proposer de changer. Dans le contenu plutôt que la barre latérale,
              pour un comportement responsive identique sur mobile (barre du haut) et ordinateur, sans
              traitement CSS à part. Masqué pour un client à une seule société (cas le plus courant). */}
          {role === 'client' && mesSocietes.length > 1 && (
            <div className="selecteur-societe">
              <label htmlFor="selecteur-societe">Activité</label>
              <select
                id="selecteur-societe"
                value={dossierActifId ?? ''}
                onChange={(e) => setDossierActifId(e.target.value)}
              >
                {mesSocietes.map((s) => <option key={s.id} value={s.id}>{s.nom}</option>)}
              </select>
            </div>
          )}
          {/* Le rôle de super-administrateur illisible après deux lectures (COUP-Q4 (A)) : la page des cabinets manque, la ligne le dit. */}
          {role === 'cabinet' && superAdminIllisible && (
            <p className="error-text" role="status">
              Le rôle de super-administrateur de ce compte n’a pas pu être lu : rechargez la page si celle des cabinets vous manque.
            </p>
          )}
          {/* Les options du cabinet illisibles : le socle seul s'affiche, et cette ligne le dit (conception 56, § 2.3). */}
          {/* Au client, à ses mots : « le socle » et « les options du cabinet » sont ceux de l'éditeur (relecture adverse du 12/12/2026). */}
          {modules.etat === 'illisibles' && (
            <p className="error-text" role="status">
              {role === 'client' ? MOTS_DU_REFUS.optionsIllisiblesDuClient : MOTS_DU_REFUS.optionsIllisibles}
            </p>
          )}
          {/* Une société, un montage. Changer de société ne quitte pas l'écran (même route), et un
              écran client resté monté gardait l'état de la précédente : ses réponses dans le
              formulaire de « Mes informations », qu'« Enregistrer » écrivait dans la nouvelle — ou
              une lecture de la précédente, plus lente, arrivée après celle de la nouvelle. La clé
              fait repartir l'écran de zéro ; une réponse de l'ancien montage n'écrit plus nulle part. */}
          {/* Les écrans se chargent à leur première visite (App.tsx, `lazy`) : la coque reste, l'écran dit qu'il arrive. */}
          {/* Un morceau périmé (le site republié pendant que l'onglet restait ouvert) se dit, et « Recharger » attend le clic. La
              limite reste montée (jamais une clé par adresse, qui remonterait DossierDetail à chaque onglet) ; l'adresse qui change
              efface l'avis et rend les autres écrans joignables. */}
          <LimiteDuChargement adresse={emplacement.pathname}>
            <Suspense fallback={<p className="muted">Chargement…</p>}>
              <Outlet key={role === 'client' ? dossierActifId ?? '' : undefined} />
            </Suspense>
          </LimiteDuChargement>
        </div>
      </main>
      {/* Le bord gauche du volet de droite, tant qu'il a un contenu. AVANT l'emplacement et non dedans : un enfant
          de plus ferait mentir `:empty`, et le volet ne disparaîtrait plus jamais. */}
      {panneauRempli && (
        <PoigneeRedimensionnement
          libelle="Largeur du panneau de droite"
          controle="panneau-droit"
          sens={-1}
          largeur={panneau}
          bornes={bornesPanneau(fenetre, barreAffichee)}
          onLargeur={setPanneauVoulu}
          onRetenir={(l) => retenirLargeur(CLE_LARGEUR_PANNEAU, l)}
          onOrigine={() => { setPanneauVoulu(null); retenirLargeur(CLE_LARGEUR_PANNEAU, null) }}
          onGlisse={setGlisse}
          className="poignee-panneau"
        />
      )}
      <EmplacementPanneauDroit />
    </div>
    </ModulesDuDossier>
  )
}
