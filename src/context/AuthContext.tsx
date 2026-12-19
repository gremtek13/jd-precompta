import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { DEUX_FACTEURS_EXIGES_EXPORTE } from '../lib/deuxFacteursExiges'
import { niveauDuJeton } from '../lib/doubleAuthentification'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { messageErreur } from '../lib/messageErreur'
import { AUCUN_RETOUR, AVIS_LIEN_SANS_SESSION, avisDuRefus, type RetourDuLien } from '../lib/recuperationMotDePasse'
import { droitsParDossier, type DroitsAcces } from '../lib/droitsAccesParDossier'
import { SITUATIONS_PUBLIEES_EXPORTEES } from '../lib/situationsPublieesDrapeau'
import { TROIS_CASES_EXPORTEES } from '../lib/troisCasesDeLAcces'
import { CASE_DOSSIER_PREVUE, colonnesAvecLaCaseDossier } from '../lib/caseDossier'

// Les colonnes des droits d'un accès. « Comptes » (étape C4b) n'est demandée qu'avec sa migration : avant, la colonne n'existe
// pas, et la lecture échouerait — l'échec tombant du côté fermé, le client perdrait tous ses droits. Typée comme la forme
// la plus longue : drapeau baissé, `droit_comptes` manque à la ligne, et `droitsDeLaLigne` n'en accorde aucun.
// « Dossier » (B6b) de même, sous `CASE_DOSSIER_PREVUE` : baissé, les colonnes d'hier au caractère près, et la case fausse.
const COLONNES_DES_DROITS = (TROIS_CASES_EXPORTEES
  ? colonnesAvecLaCaseDossier(
    'dossier_id, droit_ventes, droit_banque, droit_caisse, droit_comptes, droit_achats, droit_frais, droit_documents', CASE_DOSSIER_PREVUE)
  : SITUATIONS_PUBLIEES_EXPORTEES
    ? 'dossier_id, droit_ventes, droit_banque, droit_caisse, droit_comptes'
    : 'dossier_id, droit_ventes, droit_banque, droit_caisse'
) as 'dossier_id, droit_ventes, droit_banque, droit_caisse, droit_comptes, droit_achats, droit_frais, droit_documents, droit_dossier'

export type Role = 'cabinet' | 'client' | null

// Clé localStorage du dossier actif choisi par un client ayant plusieurs sociétés — survit à un
// rafraîchissement de page, mais reste propre à ce navigateur (pas un champ en base : ce n'est qu'une
// préférence d'affichage, sans conséquence sur les droits d'accès déjà gérés par dossierIds/RLS).
const CLE_DOSSIER_ACTIF = 'jd-precompta-dossier-actif'

// Relecture adverse du 12/12/2026 : un navigateur qui refuse le stockage (Safari sous « Bloquer tous les cookies » lève une
// SecurityError dès `localStorage.getItem`) faisait lever la lecture des rôles avant qu'elle les pose — « Chargement… » pour
// toujours, alors qu'auth-js garde alors la session en mémoire. Une préférence d'affichage illisible ne retient rien.
function lireDossierActif(): string | null {
  try {
    return localStorage.getItem(CLE_DOSSIER_ACTIF)
  } catch {
    return null
  }
}

function ecrireDossierActif(id: string) {
  try {
    localStorage.setItem(CLE_DOSSIER_ACTIF, id)
  } catch {
    // Stockage refusé : la société choisie vaut pour cet onglet, en mémoire.
  }
}

// Le compte dont la session vient d'un lien « Mot de passe oublié » et qui n'a pas encore choisi son nouveau mot de
// passe. Gardé dans le navigateur parce que la session, elle, y survit : Safari sur iPhone recharge un onglet laissé
// en arrière-plan, et sans ce drapeau l'application s'ouvrirait alors sans plus le demander. Partagé entre les onglets,
// comme la session.
const CLE_RECUPERATION = 'jd-precompta-recuperation'

function lireRecuperation(): string | null {
  try {
    return localStorage.getItem(CLE_RECUPERATION)
  } catch {
    return null
  }
}

function ecrireRecuperation(id: string | null) {
  try {
    if (id === null) localStorage.removeItem(CLE_RECUPERATION)
    else localStorage.setItem(CLE_RECUPERATION, id)
  } catch {
    // Stockage refusé (navigation privée) : la récupération reste connue de cet onglet, en mémoire.
  }
}

// `cabinetId` : le cabinet qui tient CETTE société — la charte de l'espace client suit la société affichée (ligne 23.21) :
// un client peut avoir des dossiers chez deux cabinets.
export interface SocieteClient { id: string; nom: string; cabinetId: string | null }

interface AuthState {
  session: Session | null
  role: Role
  dossierIds: string[] // dossiers accessibles (pertinent seulement pour role === 'client')
  // Sociétés accessibles avec leur nom, pour le sélecteur de société (voir Layout.tsx,
  // SelecteurSociete) — un simple client à un seul dossier n'en a jamais l'usage.
  mesSocietes: SocieteClient[]
  // Société actuellement affichée pour un client qui en a plusieurs — toutes les pages client
  // (ClientHome, ClientUpload...) lisent cette valeur plutôt que dossierIds[0], qui ignorait
  // silencieusement toute société au-delà de la première.
  dossierActifId: string | null
  setDossierActifId: (id: string) => void
  // Les droits de chaque accès du client, par dossier — « Ventes » et « Banque » (espace client, étape P1, voir
  // lib/droitsAcces.ts), et « Caisse » depuis l'étape C11 (la colonne `droit_caisse`, en base depuis le 02/11/2026 :
  // « Ma caisse », C12, la lira) —, lus avec ses accès, dans la même requête et au même moment : au changement
  // d'IDENTIFIANT seulement. Un dossier absent n'a aucun droit (`droitsSur`). « Mes ventes » et « Ma banque » s'en servent
  // pour leur route et leur entrée ; leurs écrans relisent leurs cases à la base, qui les tient de toute façon. Vide pour un
  // compte du cabinet, dont les droits sont ceux du cabinet (`admin_du_dossier`), pas ceux d'un accès.
  droitsParDossier: Readonly<Record<string, DroitsAcces>>
  // Vrai si l'utilisateur supervise tous les cabinets (voir la page Comptes master) plutôt qu'un seul —
  // résolu via l'appel RPC is_super_admin() : la table super_admins elle-même est verrouillée (RLS sans
  // aucune policy), impossible à lire directement depuis le navigateur, même pour soi-même.
  isSuperAdmin: boolean
  // La lecture du rôle de super-administrateur a échoué deux fois (COUP-Q4 (A)) : `isSuperAdmin` est faux faute de savoir, la
  // coque le dit d'une ligne.
  superAdminIllisible: boolean
  // Chef de cabinet (rôle comptable_en_chef, voir cabinet_admins.role) — donne accès à la page
  // Équipe. Un super-admin est toujours considéré chef (il gère son propre cabinet en plus de
  // superviser les autres). Sans intérêt pour role !== 'cabinet'.
  estChef: boolean
  // Cabinet du compte du cabinet connecté — sert à la page Équipe et à la charte graphique (voir lib/branding.ts).
  // Toujours null pour un client : il peut avoir des dossiers chez deux cabinets, et sa charte suit la société
  // AFFICHÉE (`mesSocietes`, `dossierActifId`), jamais le cabinet d'un premier dossier lu sans ordre (ligne 23.21).
  monCabinetId: string | null
  loading: boolean
  signOut: () => Promise<void>
  // La session ouverte par un lien « Mot de passe oublié » : l'écran du nouveau mot de passe passe avant tout autre
  // (App.tsx), jusqu'à ce qu'il soit choisi. Vrai seulement pour CE compte.
  recuperation: boolean
  terminerRecuperation: () => void
  // Ce que le lien de l'adresse n'a pas pu faire (expiré, déjà servi, refusé, ou sans session), dit jusqu'à la
  // prochaine connexion ou jusqu'à ce que l'écran le congédie.
  avisDuLien: string | null
  oublierAvisDuLien: () => void
  // Les lectures qui disent QUI est ce compte (l'équipe d'un cabinet, puis les accès d'un client) ont échoué : l'échec reste du
  // côté fermé (aucun dossier, aucun droit), et l'application ne s'ouvre pas sur un vide qu'elle n'a pas lu (App.tsx) — un
  // client lisait « Aucun dossier ne t'est encore rattaché », et un membre du cabinet devenait ce client-là.
  accesIllisibles: boolean
}

const AuthContext = createContext<AuthState | null>(null)

// `retourDuLien` : ce que l'adresse portait AU CHARGEMENT de la page (main.tsx la lit avant le premier rendu, voir
// lib/recuperationMotDePasse.ts). Sans lui, aucun lien n'est attendu.
export function AuthProvider({ children, retourDuLien = AUCUN_RETOUR }: { children: ReactNode; retourDuLien?: RetourDuLien }) {
  const [session, setSession] = useState<Session | null>(null)
  const [role, setRole] = useState<Role>(null)
  const [dossierIds, setDossierIds] = useState<string[]>([])
  const [mesSocietes, setMesSocietes] = useState<SocieteClient[]>([])
  const [dossierActifId, setDossierActifIdState] = useState<string | null>(null)
  const [droitsDuClient, setDroitsDuClient] = useState<Readonly<Record<string, DroitsAcces>>>({})
  const [isSuperAdmin, setIsSuperAdmin] = useState(false)
  const [superAdminIllisible, setSuperAdminIllisible] = useState(false)
  const [estChef, setEstChef] = useState(false)
  const [monCabinetId, setMonCabinetId] = useState<string | null>(null)
  const [accesIllisibles, setAccesIllisibles] = useState(false)
  // Tant que Supabase n'a pas répondu, `session` vaut null sans vouloir dire « déconnecté ».
  const [sessionConnue, setSessionConnue] = useState(false)
  // L'identifiant pour lequel les rôles ci-dessus ont été lus : `undefined` avant toute lecture, `null`
  // pour « personne ». Les rôles voyagent avec lui, comme l'identité d'un dossier avec son identifiant
  // (voir DossierDetail).
  const [rolesDe, setRolesDe] = useState<string | null | undefined>(undefined)
  // Le compte à qui l'écran du nouveau mot de passe est dû (voir CLE_RECUPERATION).
  const [recuperationDe, setRecuperationDe] = useState<string | null>(lireRecuperation)
  // Un lien refusé se sait dès l'adresse ; un lien sans session, à la première session connue (plus bas).
  const [avisDuLien, setAvisDuLien] = useState<string | null>(() => (retourDuLien.nature === 'refus' ? avisDuRefus(retourDuLien.code) : null))
  // Le jeton du lien, jugé UNE fois, sur la première session connue : c'est elle que le client a ouverte avec l'adresse.
  // Un ref, parce que les rappels de Supabase sont posés une seule fois.
  const jetonDuLien = useRef(retourDuLien.nature === 'recuperation' ? retourDuLien.jeton : null)

  function poserRecuperation(id: string | null) {
    setRecuperationDe(id)
    ecrireRecuperation(id)
  }

  useEffect(() => {
    function constater(s: Session | null) {
      setSession(s)
      setSessionConnue(true)
      const jeton = jetonDuLien.current
      jetonDuLien.current = null
      if (s === null) {
        // Personne n'est connecté : rien n'est dû, et un drapeau resté d'une session finie ne doit pas ressurgir à
        // la connexion suivante par mot de passe.
        poserRecuperation(null)
        // L'adresse portait un jeton et aucune session n'en est sortie : le client n'a pas pu le vérifier.
        if (jeton !== null) setAvisDuLien(AVIS_LIEN_SANS_SESSION)
      } else if (jeton !== null && s.access_token === jeton) {
        // La session ouverte par le lien : reconnue à son jeton, sans attendre `PASSWORD_RECOVERY`, que le client
        // émet après coup (un `setTimeout`) et à ceux seulement qui l'écoutent déjà.
        poserRecuperation(s.user.id)
      }
    }
    // COURSES-Q2 (A), 29/11/2026 : `getSession` rend la session du DÉPART ; un événement d'`onAuthStateChange` arrivé
    // avant elle (une déconnexion, une connexion dans un autre onglet, un jeton renouvelé) est plus récent. Sa réponse est
    // alors périmée et ne se pose plus — sans quoi elle recouvrait l'événement par une session déjà close ou remplacée,
    // jusqu'au suivant. Le démontage la périme aussi.
    let perimee = false
    supabase.auth.getSession()
      .then(({ data }) => { if (!perimee) constater(data.session) })
      // Une lecture qui lève ne doit pas laisser « Chargement… » à l'écran pour toujours : faute de
      // session, c'est l'écran de connexion qui s'affiche — comme avant que le chargement se déduise.
      .catch((e: unknown) => console.error('[session] lecture impossible :', messageErreur(e, 'raison inconnue')))
      .finally(() => setSessionConnue(true))
    const { data: sub } = supabase.auth.onAuthStateChange((evenement, s) => {
      perimee = true
      constater(s)
      // Émis aussi aux autres onglets (BroadcastChannel d'auth-js) : ils partagent la session, et l'écran avec elle.
      if (evenement === 'PASSWORD_RECOVERY' && s) poserRecuperation(s.user.id)
      // Le mot de passe changé, ici ou dans un autre onglet : plus rien n'est dû, ni à dire du lien.
      if (evenement === 'USER_UPDATED') {
        poserRecuperation(null)
        setAvisDuLien(null)
      }
      // Une connexion (ou un retour sur l'onglet) clôt ce qu'il y avait à dire d'un lien.
      if (evenement === 'SIGNED_IN') setAvisDuLien(null)
    })
    return () => { perimee = true; sub.subscription.unsubscribe() }
  }, [])

  // Les rôles se relisent quand l'IDENTITÉ change, jamais sur l'objet session. Supabase en renvoie une
  // copie neuve à chaque retour sur l'onglet (un « SIGNED_IN » émis par sa reprise de session, vérifié
  // dans auth-js, `_recoverAndRefresh`) et à chaque jeton renouvelé (« TOKEN_REFRESHED »). Relus sur
  // l'objet, les rôles repassaient `loading` à vrai : l'application entière retombait sur
  // « Chargement… » et remontait tous ses écrans, qui perdaient ce qu'ils affichaient ou ce qu'on y
  // saisissait — l'aperçu d'une récupération bancaire disparaissait ainsi après un passage par une
  // autre fenêtre, et chaque écran relisait toute sa base, deux fois.
  const userId = session?.user.id ?? null
  // Le second temps de la double authentification (C7), derrière son drapeau : à aal1, un compte exigé ne lit rien —
  // ses rôles se relisent quand le code est donné, au changement de NIVEAU. Le drapeau baissé : l'identité seule.
  const cleDesRoles = userId !== null && DEUX_FACTEURS_EXIGES_EXPORTE
    ? `${userId}|${niveauDuJeton(session?.access_token ?? '') ?? '?'}` : userId

  // Le chargement se DÉDUIT, il ne se pose pas. Posé par l'effet qui lit les rôles, il retombait
  // à faux dès le premier rendu — aucune session n'étant encore connue, il n'y avait rien à lire —, puis
  // ne repassait à vrai qu'APRÈS le rendu qui recevait la session. Entre les deux, l'application
  // affichait l'écran de connexion au démarrage, puis montait ses écrans sans rôle, qu'elle démontait
  // aussitôt ; et quand un autre compte se connectait, un rendu passait avec sa session et les rôles du
  // compte précédent. Déduit, il est vrai DANS le rendu où la session arrive ou change de compte.
  // Personne n'étant connecté, il n'y a rien à attendre : l'écran de connexion vient tout de suite.
  const loading = !sessionConnue || (cleDesRoles !== null && rolesDe !== cleDesRoles)

  // Déduite comme le chargement : le drapeau ne vaut que pour le compte connecté (une session n'est posée qu'une fois
  // connue). Elle n'attend pas les rôles — l'écran du nouveau mot de passe n'en a pas besoin, et rien d'autre ne doit
  // s'afficher avant lui.
  const recuperation = userId !== null && recuperationDe === userId

  function terminerRecuperation() {
    poserRecuperation(null)
    setAvisDuLien(null)
  }

  useEffect(() => {
    let cancelled = false

    async function resolveRole() {
      if (!userId) {
        setRole(null)
        setDossierIds([])
        setMesSocietes([])
        setDossierActifIdState(null)
        setDroitsDuClient({})
        setIsSuperAdmin(false)
        setSuperAdminIllisible(false)
        setEstChef(false)
        setMonCabinetId(null)
        setAccesIllisibles(false)
        setRolesDe(null)
        return
      }

      const { data: adminRow, error: erreurEquipe } = await supabase
        .from('cabinet_admins')
        .select('cabinet_id, role')
        .eq('user_id', userId)
        .maybeSingle()

      if (cancelled) return

      // L'équipe illisible : on ne sait pas si ce compte est du cabinet ou un client. Ni l'un ni l'autre ne s'ouvre.
      if (erreurEquipe) {
        setRole(null)
        setDossierIds([])
        setMesSocietes([])
        setDossierActifIdState(null)
        setDroitsDuClient({})
        setIsSuperAdmin(false)
        setSuperAdminIllisible(false)
        setEstChef(false)
        setMonCabinetId(null)
        setAccesIllisibles(true)
        setRolesDe(cleDesRoles)
        return
      }

      if (adminRow) {
        // LE RÔLE ILLISIBLE SE DIT (COUP-Q4 (A), 14/12/2026). Une lecture ratée (réseau) traitait le compte en silence comme un compte
        // ordinaire : la page des cabinets disparaissait sans explication. Une seconde lecture, puis la ligne de la coque. Rien
        // n'est ouvert à tort : l'échec reste du côté fermé, et la base juge toujours.
        let lecture = await supabase.rpc('is_super_admin')
        if (cancelled) return
        if (lecture.error) {
          lecture = await supabase.rpc('is_super_admin')
          if (cancelled) return
        }
        const estSuperAdmin = lecture.error ? false : lecture.data
        setRole('cabinet')
        setDossierIds([])
        setMesSocietes([])
        setDossierActifIdState(null)
        setDroitsDuClient({})
        setIsSuperAdmin(!!estSuperAdmin)
        setEstChef(!!estSuperAdmin || adminRow.role === 'comptable_en_chef')
        setMonCabinetId(adminRow.cabinet_id)
        setAccesIllisibles(false)
        setSuperAdminIllisible(!!lecture.error)
        setRolesDe(cleDesRoles)
        return
      }

      // Les droits viennent avec les accès, dans la même lecture : une seconde requête pourrait revenir d'un autre état de
      // la base que la première. Lue en échec, la liste est vide, et avec elle les droits — l'échec tombe du côté fermé.
      const { data: memberships, error: erreurAcces } = await supabase
        .from('memberships')
        .select(COLONNES_DES_DROITS)
        .eq('user_id', userId)

      if (cancelled) return

      const ids = (memberships ?? []).map((m) => m.dossier_id)

      // Nom + cabinet de chaque société accessible, en un seul aller-retour — sert au sélecteur de
      // société (voir mesSocietes ci-dessus) et, pour le cabinet_id, uniquement à la charte graphique
      // (lib/branding.ts), qui suit la société AFFICHÉE : sans conséquence sur les droits d'accès, déjà gérés
      // par dossierIds/RLS. Best-effort : un échec ici ne doit pas empêcher la connexion — lue en échec, la
      // liste est vide, et la charte reste celle de l'application.
      let societes: SocieteClient[] = []
      if (ids.length > 0) {
        const { data: dossiersData, error: dossiersErreur } = await supabase.from('dossiers').select('id, nom, cabinet_id').in('id', ids)
        if (!dossiersErreur && dossiersData) {
          societes = dossiersData.map((d) => ({ id: d.id, nom: d.nom, cabinetId: d.cabinet_id ?? null }))
        }
      }
      if (cancelled) return

      // Restaure la société choisie au dernier passage (voir CLE_DOSSIER_ACTIF) si elle est toujours
      // accessible, sinon retombe sur la première — jamais une société qu'un accès révoqué depuis
      // aurait retirée entre-temps.
      const dossierSauvegarde = lireDossierActif()
      const dossierActif = dossierSauvegarde && ids.includes(dossierSauvegarde) ? dossierSauvegarde : (ids[0] ?? null)

      setRole('client')
      setDossierIds(ids)
      setMesSocietes(societes)
      setDossierActifIdState(dossierActif)
      setDroitsDuClient(droitsParDossier(memberships ?? []))
      setIsSuperAdmin(false)
      setSuperAdminIllisible(false)
      setEstChef(false)
      setMonCabinetId(null)
      setAccesIllisibles(!!erreurAcces)
      setRolesDe(cleDesRoles)
    }

    resolveRole()
    return () => {
      cancelled = true
    }
  }, [userId, cleDesRoles])

  async function signOut() {
    // CE QUE LA SOURCE DE LA BIBLIOTHÈQUE DIT, ET QUI CORRIGE L'INTUITION (vérifié dans
    // `@supabase/auth-js`, GoTrueClient._signOut) : sur une erreur SERVEUR — réseau, 5xx —
    // `removeCurrentSession()` est appelé AVANT que l'erreur soit rendue, donc la session locale
    // part quand même et l'écran revient bien à la connexion. Un seul chemin laisse l'utilisateur
    // connecté sans le dire : une erreur sur la LECTURE de la session locale, qui sort avant tout
    // retrait. Étroit, mais silencieux — et sur un poste de cabinet partagé, c'est une session
    // laissée ouverte derrière un bouton qui n'a rien fait de visible.
    // ET IL Y A PIRE QUE LE LOCAL : la portée par défaut est `global`, donc « Déconnexion » promet
    // de fermer TOUTES les sessions du compte. Sur une erreur réseau, la révocation côté serveur
    // n'a PAS eu lieu — le jeton reste valide jusqu'à son expiration, et rien ne le dit.
    // Best-effort JOURNALISÉ plutôt que remonté : l'écran est déjà reparti à la connexion dans le
    // cas courant, donc un message n'aurait personne à qui parler — mais l'avaler sans trace
    // rendrait ce chemin indiagnosticable. C'est le précédent `tauxChange.tauxBce`.
    const { error } = await supabase.auth.signOut()
    if (error) console.error('[signOut] déconnexion incomplète :', error.message)
  }

  function setDossierActifId(id: string) {
    setDossierActifIdState(id)
    ecrireDossierActif(id)
  }

  return (
    <AuthContext.Provider
      value={{
        session, role, dossierIds, mesSocietes, dossierActifId, setDossierActifId, droitsParDossier: droitsDuClient, isSuperAdmin, superAdminIllisible, estChef,
        monCabinetId, loading, signOut, recuperation, terminerRecuperation, avisDuLien, oublierAvisDuLien: () => setAvisDuLien(null),
        accesIllisibles,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth doit être utilisé dans AuthProvider')
  return ctx
}
