import { lazy, useEffect } from 'react'
import { HashRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import { OptionsDuCabinetProvider, useDroitsAffiches } from './context/OptionsDuCabinetContext'
import { useModulesOuverts } from './context/ModulesOuverts'
import { routeDuCabinetOuverte, routeDuClientOuverte, type RouteDeLEspaceClient } from './lib/modulesDuCabinet'
import { lireRetourDuLien, type RetourDuLien } from './lib/recuperationMotDePasse'
import Layout from './components/Layout'
import LimiteDuChargement from './components/LimiteDuChargement'
import Login from './pages/Login'
import NouveauMotDePasse from './pages/NouveauMotDePasse'
import CodeDeConnexion from './pages/CodeDeConnexion'
import { etatDeLaSession, facteursDeLaSession, niveauDuJeton, porteDeLApplication, registreDe } from './lib/doubleAuthentification'
import { DEUX_FACTEURS_EXIGES_EXPORTE, SESSION_FERMEE_PAR_LE_RETRAIT, porteDeLExigence } from './lib/deuxFacteursExiges'
import { useExigenceDeuxFacteurs } from './lib/useExigenceDeuxFacteurs'
import InscriptionExigee from './pages/InscriptionExigee'
import { mesVentesOuvertes } from './lib/espaceVentesDrapeau'
import { VENTES_DU_CLIENT_EXPORTEES } from './lib/encaissementsFacturesDrapeau'
import { maBanqueOuverte } from './lib/banqueClientDrapeau'
import { CAISSE_DU_CLIENT_EXPORTEE, maCaisseOuverte } from './lib/caisseClientDrapeau'
import { mesComptesOuverts, SITUATIONS_PUBLIEES_EXPORTEES } from './lib/situationsPublieesDrapeau'
import { DOCUMENTS_ET_DEMANDES_PREVUS } from './lib/documentsEtDemandes'
import { lettresDuClientOuvertes, lettresDuClientPrevues } from './lib/lettresDuClientDrapeau'
import { mesDemandesOuvertes, mesDocumentsOuverts } from './lib/documentsEtDemandesVueDrapeau'
import { ACHATS_DU_CLIENT_PREVUS } from './lib/achatsClient'
import { mesAchatsOuverts } from './lib/achatsClientVueDrapeau'
import { NOTES_DE_FRAIS_PREVUES } from './lib/notesDeFraisDrapeau'
import { mesNotesDeFraisOuvertes } from './lib/notesDeFraisVueDrapeau'
import { COUVERTURE_EXPORTEE } from './lib/couvertureReleve'
import { monAnalyseOuverte } from './lib/analyseClientDrapeau'
import { maTresorerieOuverte, TRESORERIE_A_90_JOURS_OFFERTE } from './lib/tresorerieClientDrapeau'
import SousLaLectureDuDossier from './components/SousLaLectureDuDossier'
import PrechargementDeLOnglet from './pages/dossier/PrechargementDeLOnglet'
import { LECTURES_DU_CLIENT_RESSERREES } from './lib/caseDossier'
import { CHARGEURS_DES_PAGES, cheminDuFragment, prechargerLaPage } from './pages/chargeursDesPages'

// LE PREMIER CHARGEMENT (05/12/2026) : les écrans d'après la connexion se chargent à leur première visite (`lazy`), sous le
// « Chargement… » de la coque (Layout.tsx) ; l'entrée ne porte plus que les portes (connexion, code, mot de passe) et la coque.
// Leurs imports vivent dans pages/chargeursDesPages.ts, que le préchargement de la première page appelle aussi (19/12/2026).
const SecuriteDuCompte = lazy(CHARGEURS_DES_PAGES.SecuriteDuCompte)
const LicencesDesComposants = lazy(CHARGEURS_DES_PAGES.LicencesDesComposants)
const DossiersList = lazy(CHARGEURS_DES_PAGES.DossiersList)
// Son onglet part en même temps qu'elle : `PrechargementDeLOnglet`, autour de ses deux routes (plus bas).
const DossierDetail = lazy(CHARGEURS_DES_PAGES.DossierDetail)
const ClientHome = lazy(CHARGEURS_DES_PAGES.ClientHome)
const ClientUpload = lazy(CHARGEURS_DES_PAGES.ClientUpload)
const ClientInformations = lazy(CHARGEURS_DES_PAGES.ClientInformations)
const ClientSimulation = lazy(CHARGEURS_DES_PAGES.ClientSimulation)
const ClientVentes = lazy(CHARGEURS_DES_PAGES.ClientVentes)
const ClientBanque = lazy(CHARGEURS_DES_PAGES.ClientBanque)
const ClientCaisse = lazy(CHARGEURS_DES_PAGES.ClientCaisse)
const ClientComptes = lazy(CHARGEURS_DES_PAGES.ClientComptes)
const ClientDocuments = lazy(CHARGEURS_DES_PAGES.ClientDocuments)
const ClientLettresDeMission = lazy(CHARGEURS_DES_PAGES.ClientLettresDeMission)
const ClientDemandes = lazy(CHARGEURS_DES_PAGES.ClientDemandes)
const ClientAchats = lazy(CHARGEURS_DES_PAGES.ClientAchats)
const ClientNotesDeFrais = lazy(CHARGEURS_DES_PAGES.ClientNotesDeFrais)
const ClientEcheancier = lazy(CHARGEURS_DES_PAGES.ClientEcheancier)
const ClientAnalyse = lazy(CHARGEURS_DES_PAGES.ClientAnalyse)
const ClientTresorerie = lazy(CHARGEURS_DES_PAGES.ClientTresorerie)
const SuperAdminPage = lazy(CHARGEURS_DES_PAGES.SuperAdminPage)
const EquipePage = lazy(CHARGEURS_DES_PAGES.EquipePage)
const CabinetBrandingPage = lazy(CHARGEURS_DES_PAGES.CabinetBrandingPage)
const RetourBanque = lazy(CHARGEURS_DES_PAGES.RetourBanque)

// Un lien « Mot de passe oublié » refusé (expiré, déjà servi) alors qu'une AUTRE session est ouverte dans ce
// navigateur : il se dit avant l'application, sans fermer la session en place.
function LienSansEffet({ avis, email, onContinuer, onDeconnexion }: {
  avis: string
  email: string | null
  onContinuer: () => void
  onDeconnexion: () => void
}) {
  return (
    <div className="login-shell">
      <div className="card login-card">
        <div className="brand-mark brand-mark-lg" style={{ margin: '0 auto' }}>JD</div>
        <h1>Lien de réinitialisation</h1>
        <p className="error-text" role="alert">{avis}</p>
        <p className="muted" style={{ margin: '12px 0 20px' }}>
          {email ? `Session ouverte avec le compte ${email}.` : 'Une session est déjà ouverte.'} Pour recevoir un nouveau lien :
          se déconnecter, puis choisir « Mot de passe oublié ? ».
        </p>
        <button className="btn btn-primary" type="button" onClick={onContinuer} style={{ width: '100%' }}>
          Continuer
        </button>
        <button className="btn btn-outline btn-sm" type="button" onClick={onDeconnexion} style={{ marginTop: 14 }}>
          Se déconnecter
        </button>
      </div>
    </div>
  )
}

function Gate() {
  const {
    session, role, isSuperAdmin, estChef, loading, signOut,
    recuperation, terminerRecuperation, avisDuLien, oublierAvisDuLien, accesIllisibles,
  } = useAuth()
  // LES MODULES DU CABINET (conception 56, OPT3) : une route d'un module fermé ne se monte pas, et son adresse mène à
  // l'accueil de l'espace (la redirection `*`). Les cases d'un accès client sont masquées par leur module (`useDroitsAffiches`)
  // avant que les prédicats d'hier les lisent. Le drapeau baissé : tout ouvert, sans lecture, les routes d'hier.
  const modules = useModulesOuverts()
  const droits = useDroitsAffiches()
  const ouverte = (route: RouteDeLEspaceClient) => routeDuClientOuverte(route, modules.ouverts)
  const navigate = useNavigate()

  // Le fragment d'un lien d'authentification n'est pas une route. Le client le vide lui-même quand il ouvre la
  // session ; il le LAISSE quand le lien est refusé, ou quand son jeton n'a pas pu être vérifié. Une fois la session
  // connue, le client en a fini avec l'adresse : on la remplace, pour que ni l'erreur ni un jeton n'y restent.
  useEffect(() => {
    if (!loading && lireRetourDuLien(window.location.href).nature !== 'aucun') navigate('/', { replace: true })
  }, [loading, navigate])

  // LE MORCEAU DE LA PREMIÈRE PAGE (19/12/2026, pages/chargeursDesPages.ts) : dès que le rôle est lu, celui de la page que l'adresse
  // montera part, pendant la lecture des modules du cabinet, au lieu d'attendre le rendu des routes. Rien n'est monté ni décidé ici.
  // Des accès illisibles n'ouvrent aucun écran : aucun morceau ne part.
  useEffect(() => {
    if (role === null || accesIllisibles) return
    prechargerLaPage(role, cheminDuFragment(window.location.hash))
  }, [role, accesIllisibles])

  // LE SECOND FACTEUR (ligne 51.5, étape C7) : une session dont le compte a un facteur vérifié et qui n'a pas donné son code
  // n'ouvre aucun écran. La porte se lit sur la session elle-même (son jeton et la copie de l'utilisateur qu'elle porte,
  // lib/doubleAuthentification.ts), dans le rendu : le code donné, auth-js annonce la session élevée et la porte s'ouvre.
  // Rien n'est encore exigé en base (premier temps).
  const porte = session ? porteDeLApplication(etatDeLaSession(session)) : 'ouverte'
  // LE SECOND TEMPS (C7, SEC-Q3), derrière son drapeau : un compte que le cabinet a exigé et qui n'a plus de facteur est
  // mené à l'inscription avant tout écran ; la base ne lui ouvre rien d'autre. Une session que le retrait du second facteur a
  // fermée — la base refuse tout jeton d'avant lui, `aal2` compris — se reconnecte, avant tout écran (prep-20#3). Le drapeau
  // baissé, la porte d'hier seule.
  const exigence = useExigenceDeuxFacteurs(session?.user.id ?? null, session?.access_token ?? null)
  const porteExigee = session
    ? porteDeLExigence(DEUX_FACTEURS_EXIGES_EXPORTE, niveauDuJeton(session.access_token), exigence, etatDeLaSession(session))
    : 'ouverte'
  // À aal1, un compte exigé ne lit pas ses rôles : la base dit son espace, pour le vous ou le tu.
  const espaceDeLaPorte = exigence.etat === 'lue' && exigence.valeur.espace !== null
    ? exigence.valeur.espace : role === 'cabinet' ? 'cabinet' : 'client'

  // Avant tout autre écran, et avant même les rôles : rien de l'application ne s'ouvre tant que le mot de passe n'est
  // pas choisi — et, pour un compte qui a un second facteur, tant que son code n'est pas donné (le service refuse alors le
  // changement de mot de passe d'une session `aal1`). Les deux écrans du lien parlent à l'infinitif (le rôle n'est pas encore lu : ni tu ni vous), comme celui du mot de passe.
  if (recuperation) {
    if (session && porte === 'code') {
      return (
        <CodeDeConnexion
          registre="neutre" motif="recuperation" email={session.user.email ?? null}
          facteurs={facteursDeLaSession(session)} onDeconnexion={signOut}
        />
      )
    }
    return <NouveauMotDePasse email={session?.user.email ?? null} onTermine={terminerRecuperation} onDeconnexion={signOut} />
  }
  if (loading) return <div className="login-shell"><p className="muted">Chargement…</p></div>
  if (!session) return <Login avis={avisDuLien} />
  if (avisDuLien) {
    return <LienSansEffet avis={avisDuLien} email={session.user.email ?? null} onContinuer={oublierAvisDuLien} onDeconnexion={signOut} />
  }
  if (porteExigee === 'lecture') return <div className="login-shell"><p className="muted">Chargement…</p></div>
  if (porteExigee === 'illisible') {
    return (
      <div className="login-shell">
        <p role="alert">La double authentification de ce compte n’a pas pu être vérifiée : rien ne s’ouvre avant elle.</p>
        <button type="button" className="btn btn-sm" onClick={signOut}>Se déconnecter</button>
      </div>
    )
  }
  if (porteExigee === 'reconnexion') {
    return (
      <div className="login-shell">
        <p role="alert">{SESSION_FERMEE_PAR_LE_RETRAIT}</p>
        <button type="button" className="btn btn-sm" onClick={signOut}>Se reconnecter</button>
      </div>
    )
  }
  if (porteExigee === 'inscription') {
    return <InscriptionExigee espace={espaceDeLaPorte} email={session.user.email ?? null} onDeconnexion={signOut} />
  }
  // Les accès du compte illisibles (AuthContext) : aucun écran, ni du cabinet ni du client, ne s'ouvre sur un vide qu'il n'a pas
  // lu. Dit sans tutoyer ni vouvoyer : on ne sait pas, ici, à qui l'on parle. Avant l'attente des modules, qui se lisent
  // pour une société que des accès illisibles ne désignent pas.
  if (accesIllisibles) {
    return (
      <div className="login-shell">
        <div className="card login-card">
          <p className="error-text" role="alert">
            Les accès de ce compte n’ont pas pu être lus : rien ne s’ouvre sans eux. Recharger la page ; si cela dure, prévenir le cabinet.
          </p>
          <button className="btn btn-primary" type="button" onClick={() => window.location.reload()} style={{ width: '100%', marginTop: 12 }}>
            Recharger la page
          </button>
          <button className="btn btn-outline btn-sm" type="button" onClick={signOut} style={{ marginTop: 14 }}>
            Se déconnecter
          </button>
        </div>
      </div>
    )
  }

  // Les modules du cabinet pas encore revenus : rien ne s'affiche qui pourrait disparaître (le vide est une affirmation).
  if (role !== null && modules.etat === 'lecture') return <div className="login-shell"><p className="muted">Chargement…</p></div>
  // Après les rôles, pour parler à chacun comme il faut : le cabinet se vouvoie, le client se tutoie.
  if (porte === 'code') {
    return (
      <CodeDeConnexion
        registre={registreDe(espaceDeLaPorte)} motif="connexion" email={session.user.email ?? null}
        facteurs={facteursDeLaSession(session)} onDeconnexion={signOut}
      />
    )
  }

  // Hors de la coque, la même limite : un écran chargé à sa première visite qui viendrait s'y monter dirait aussi un morceau périmé.
  return (
    <LimiteDuChargement>
      <Routes>
        <Route element={<Layout />}>
          {role === 'cabinet' && (
            <>
              <Route path="/dossiers" element={<DossiersList />} />
              <Route path="/dossiers/:id" element={<PrechargementDeLOnglet><DossierDetail /></PrechargementDeLOnglet>} />
              {/* L'onglet actif (Pièces, Banque...) fait partie de l'URL — voir DossierDetail — pour que
                  le bouton "retour" du navigateur (ex. après avoir ouvert une pièce dans un nouvel
                  onglet) revienne au bon endroit plutôt qu'à la liste des dossiers. */}
              <Route path="/dossiers/:id/:tab" element={<PrechargementDeLOnglet><DossierDetail /></PrechargementDeLOnglet>} />
              {isSuperAdmin && <Route path="/comptes-master" element={<SuperAdminPage />} />}
              {estChef && <Route path="/equipe" element={<EquipePage />} />}
              {estChef && <Route path="/apparence" element={<CabinetBrandingPage />} />}
              {/* Le retour de la banque après son accord (connexion bancaire) : `public/retour-banque.html`
                  y recopie les paramètres que la banque a mis dans l'adresse. */}
              {routeDuCabinetOuverte('/retour-banque', modules.ouverts) && <Route path="/retour-banque" element={<RetourBanque />} />}
              <Route path="/securite" element={<SecuriteDuCompte espace="cabinet" />} />
              <Route path="/licences-des-composants" element={<LicencesDesComposants espace="cabinet" />} />
              <Route path="*" element={<Navigate to="/dossiers" replace />} />
            </>
          )}
          {role === 'client' && (
            <>
              <Route path="/accueil" element={<ClientHome />} />
              <Route path="/mes-pieces" element={<ClientUpload />} />
              <Route path="/mes-informations" element={<SousLaLectureDuDossier titre="Mes informations" resserrees={LECTURES_DU_CLIENT_RESSERREES}><ClientInformations /></SousLaLectureDuDossier>} />
              {ouverte('/ma-simulation') && <Route path="/ma-simulation" element={<ClientSimulation />} />}
              {/* « Mon échéancier » (ligne 51.5, étape C1) : à tout accès client ; les montants, sous « Banque » seulement. */}
              <Route path="/mon-echeancier" element={<SousLaLectureDuDossier titre="Mon échéancier" resserrees={LECTURES_DU_CLIENT_RESSERREES}><ClientEcheancier /></SousLaLectureDuDossier>} />
              {/* « Mes ventes » (espace client, étape P4a) : seulement si la société AFFICHÉE porte la case « Ventes » — un client
                  à plusieurs sociétés peut l'avoir sur l'une et pas sur l'autre. Sans elle, l'adresse renvoie à l'accueil, et
                  changer de société pour une qui ne la porte pas y ramène aussi ; la base refuse de toute façon (P2). */}
              {ouverte('/mes-ventes') && mesVentesOuvertes(VENTES_DU_CLIENT_EXPORTEES, droits.ventes) && <Route path="/mes-ventes" element={<ClientVentes />} />}
              {/* « Ma banque » (espace client, étape P9) : de même, seulement si la société AFFICHÉE porte la case « Banque ». */}
              {ouverte('/ma-banque') && maBanqueOuverte(COUVERTURE_EXPORTEE, droits.banque) && <Route path="/ma-banque" element={<ClientBanque />} />}
              {/* « Ma caisse » (ligne 26.6, étape C12a) : de même, seulement si la société AFFICHÉE porte la case « Caisse ». */}
              {ouverte('/ma-caisse') && maCaisseOuverte(CAISSE_DU_CLIENT_EXPORTEE, droits.caisse) && <Route path="/ma-caisse" element={<ClientCaisse />} />}
              {/* « Mes comptes » (ligne 51.5, étape C4b) : de même, seulement si la société AFFICHÉE porte la case « Comptes ». */}
              {ouverte('/mes-comptes') && mesComptesOuverts(SITUATIONS_PUBLIEES_EXPORTEES, droits.comptes) && <Route path="/mes-comptes" element={<ClientComptes />} />}
              {/* « Mes documents » (ligne 51.5, étape B3a) : avec sa migration, et la case « Documents » sur la société AFFICHÉE ;
                  « Mes demandes », à tout accès client, avec sa migration seulement. */}
              {ouverte('/mes-documents') && mesDocumentsOuverts(DOCUMENTS_ET_DEMANDES_PREVUS, droits.documents) && <Route path="/mes-documents" element={<ClientDocuments />} />}
              {/* « Mes lettres de mission » (ligne 47, étape LM6) : avec sa migration, et la case « Documents » sur la société AFFICHÉE. */}
              {ouverte('/mes-lettres-de-mission') && lettresDuClientOuvertes(lettresDuClientPrevues(), droits.documents) && <Route path="/mes-lettres-de-mission" element={<ClientLettresDeMission />} />}
              {ouverte('/mes-demandes') && mesDemandesOuvertes(DOCUMENTS_ET_DEMANDES_PREVUS) && <Route path="/mes-demandes" element={<SousLaLectureDuDossier titre="Mes demandes" resserrees={LECTURES_DU_CLIENT_RESSERREES}><ClientDemandes /></SousLaLectureDuDossier>} />}
              {/* « Mes achats » (ligne 51.5, étape B5) : avec sa migration (B4), et la case « Achats » sur la société AFFICHÉE. */}
              {ouverte('/mes-achats') && mesAchatsOuverts(ACHATS_DU_CLIENT_PREVUS, droits.achats) && <Route path="/mes-achats" element={<ClientAchats />} />}
              {/* « Mes notes de frais » (ligne 51.5, étape B8) : avec sa migration (B7), et la case « Notes de frais » ou « Achats » (B8-Q1) sur la société AFFICHÉE. */}
              {ouverte('/mes-notes-de-frais') && mesNotesDeFraisOuvertes(NOTES_DE_FRAIS_PREVUES, droits) && <Route path="/mes-notes-de-frais" element={<ClientNotesDeFrais />} />}
              {ouverte('/mon-analyse') && monAnalyseOuverte(mesVentesOuvertes(VENTES_DU_CLIENT_EXPORTEES, droits.ventes), maBanqueOuverte(COUVERTURE_EXPORTEE, droits.banque)) && <Route path="/mon-analyse" element={<ClientAnalyse />} />}
              {/* « Ma trésorerie » (ligne 51.5, étape C8) : derrière son drapeau, quand « Ma banque » s'offre sur la société AFFICHÉE. */}
              {ouverte('/ma-tresorerie') && maTresorerieOuverte(TRESORERIE_A_90_JOURS_OFFERTE, maBanqueOuverte(COUVERTURE_EXPORTEE, droits.banque)) && <Route path="/ma-tresorerie" element={<ClientTresorerie />} />}
              <Route path="/securite" element={<SecuriteDuCompte espace="client" />} />
              <Route path="/licences-des-composants" element={<LicencesDesComposants espace="client" />} />
              <Route path="*" element={<Navigate to="/accueil" replace />} />
            </>
          )}
        </Route>
      </Routes>
    </LimiteDuChargement>
  )
}

// `retourDuLien` : ce que l'adresse portait au chargement de la page, lu par main.tsx avant le premier rendu.
export default function App({ retourDuLien }: { retourDuLien: RetourDuLien }) {
  return (
    // HashRouter plutôt que BrowserRouter : GitHub Pages est un hébergeur de fichiers statiques sans
    // routage côté serveur. Avec BrowserRouter, rafraîchir sur une route imbriquée (ex. /dossiers/:id)
    // fait une vraie requête HTTP que GitHub Pages ne sait pas résoudre → 404. Avec HashRouter, tout
    // ce qui suit le # (ex. /#/dossiers/xxx) reste côté navigateur, jamais envoyé au serveur.
    <HashRouter>
      <AuthProvider retourDuLien={retourDuLien}>
        <OptionsDuCabinetProvider>
          <Gate />
        </OptionsDuCabinetProvider>
      </AuthProvider>
    </HashRouter>
  )
}
