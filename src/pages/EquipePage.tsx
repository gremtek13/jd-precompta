import CarteDeFenetre from '../components/CarteDeFenetre'
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import DeuxFacteursDesComptes from '../components/DeuxFacteursDesComptes'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { extraireErreurFonction, MOTS_DES_REFUS_DES_FONCTIONS } from '../lib/invokeErreur'
import type { CabinetAdmin, Dossier, DossierAssignation, RoleCabinetAdmin } from '../lib/types'
import { lireTout } from '../lib/lectureComplete'
import BandeauLecturePartielle from '../components/BandeauLecturePartielle'
import ConfirmationArticle from './dossier/ConfirmationArticle'
import { echecDuGeste, finDePhrase, messageErreur } from '../lib/messageErreur'
import {
  LIBELLE_DU_ROLE, avisDuMembreAjoute, compteDeLaReponse, confirmationDeLEntree, copieDuRefus, corpsDuMembre,
  refusAConfirmerLEntree,
} from '../lib/creationDesComptes'
import { LONGUEUR_MINIMALE_MOT_DE_PASSE, REGLE_DU_MOT_DE_PASSE, refusDeLaRegle } from '../lib/recuperationMotDePasse'
import { useDerniereLecture } from '../lib/derniereLecture'
import { AUCUNE_LIGNE_RETIREE } from '../lib/versionLue'
import { accorder } from '../lib/pluriel'

// Gestion de l'équipe du cabinet — réservée aux chefs de cabinet (voir Layout, lien affiché seulement
// si estChef) : un "comptable en chef" voit tous les dossiers du cabinet, un simple "comptable"
// seulement ceux qui lui sont explicitement assignés ici. Seule la création du compte de connexion
// passe par une Edge Function (clé de service nécessaire pour créer un compte Auth) — le reste
// (retrait, changement de rôle, assignation de dossiers) se fait directement, protégé par les règles
// de sécurité (RLS) : un simple comptable qui tenterait ces actions serait de toute façon refusé côté
// serveur, pas seulement caché côté écran.
/** Ce que dit la ligne du chef connecté quand aucun autre chef n'est lu : ni « Retirer » ni changement de rôle. */
export const SEUL_CHEF_DU_CABINET = 'Seul chef du cabinet : votre rôle et votre accès ne changent pas d’ici.'

export default function EquipePage() {
  const { session, monCabinetId } = useAuth()
  const [membres, setMembres] = useState<CabinetAdmin[]>([])
  const [lectureIncomplete, setLectureIncomplete] = useState<string | null>(null)
  const [dossiers, setDossiers] = useState<Dossier[]>([])
  const [assignations, setAssignations] = useState<DossierAssignation[]>([])
  const [loading, setLoading] = useState(true)

  const [ajout, setAjout] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<RoleCabinetAdmin>('comptable')
  const [enregistrement, setEnregistrement] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  // Ce que le dernier ajout a fait du compte (décision du cabinet du 10/10/2026 : un compte qui existe déjà garde son mot
  // de passe) — sans cet avis, le chef communiquerait un mot de passe qui n'a pas été posé.
  const [avisAjout, setAvisAjout] = useState<string | null>(null)
  // L'entrée dans l'équipe d'un client d'un dossier de ce cabinet (23Q2Q2-Q1, décision du cabinet du 26/10/2026) : la
  // fonction a refusé l'ajout en disant qu'une confirmation est possible. L'adresse, le mot de passe et le rôle sont gardés
  // TELS QU'ILS SONT PARTIS : la fenêtre nomme ce que le second appel enverra, quoi qu'il arrive ensuite aux champs.
  const [aConfirmer, setAConfirmer] = useState<{ email: string; password: string; role: RoleCabinetAdmin } | null>(null)
  // Verrou d'exécution de l'ajout, en `useRef` : `setEnregistrement(true)` ne prend effet qu'au rendu suivant, donc
  // `disabled={enregistrement}` laissait passer deux soumissions rapprochées. Le second `create-team-member` trouve le
  // compte que le premier vient de créer et répond une ERREUR sur un membre bien ajouté (même défaut qu'`AccesTab`). La
  // confirmation de l'entrée d'un client passe sous le MÊME verrou.
  const ajoutEnCours = useRef(false)
  // « Annuler » ou Échap sur la confirmation de l'entrée (FEN-Q1) : son ouvreur, « Créer le compte », était désactivé pendant
  // l'appel et le focus perdu — la fenêtre ne savait le rendre à personne (le banc des fenêtres, 02/12/2026). On le rend au
  // bouton, réactivé, une fois la confirmation partie.
  const boutonCreer = useRef<HTMLButtonElement | null>(null)
  // Un état, pas un `useRef` booléen : ce n'est pas un verrou d'exécution (verrousExecution.test.ts).
  const [focusARendre, setFocusARendre] = useState(false)

  const [gestionDossiersDe, setGestionDossiersDe] = useState<CabinetAdmin | null>(null)
  const assignationEnCours = useRef(false)
  const roleEnCours = useRef(false)
  const [roleEnVol, setRoleEnVol] = useState(false)
  const [assignationEnVol, setAssignationEnVol] = useState(false)
  // Le verrou du retrait d'un membre, posé avant la confirmation et relâché après la relecture : deux clics du même geste
  // partaient du même rendu, et la seconde suppression, ne trouvant plus la ligne, disait « aucune ligne retirée » d'un membre
  // que la première venait de retirer.
  const retraitEnCours = useRef(false)
  const [retraitEnVol, setRetraitEnVol] = useState(false)

  // Fermer la fenêtre d'ajout l'abandonne : la saisie s'efface — le mot de passe, en clair, restait dans l'état de la page et
  // reparaissait à la réouverture, alors que la question d'Échap disait la saisie perdue.
  function fermerLAjout() {
    setAjout(false)
    setEmail('')
    setPassword('')
    setRole('comptable')
    setErreur(null)
  }

  // Seule la dernière lecture partie écrit : une relecture plus ancienne, revenue après, ne remplace rien (lib/derniereLecture.ts).
  const commencerLecture = useDerniereLecture()
  async function load() {
    const courante = commencerLecture()
    if (!monCabinetId) return
    setLoading(true)
    // Les trois grandissent avec le cabinet : membres, clients, et le produit des deux pour les
    // assignations. Tri TOTAL partout — `cabinet_admins` n'a pas de colonne `id` (sa clé est
    // (user_id, cabinet_id), voir CLES_PRIMAIRES), donc on trie sur `user_id`.
    const [lectureMembres, lectureDossiers, lectureAssignations] = await Promise.all([
      lireTout<CabinetAdmin>((debut, fin) =>
        supabase.from('cabinet_admins').select('user_id, cabinet_id, role, email', { count: 'exact' })
          .eq('cabinet_id', monCabinetId).order('user_id').range(debut, fin),
      ),
      lireTout<Dossier>((debut, fin) =>
        supabase.from('dossiers').select('*', { count: 'exact' })
          .eq('cabinet_id', monCabinetId).order('nom').order('id').range(debut, fin),
      ),
      lireTout<DossierAssignation>((debut, fin) =>
        supabase.from('dossier_assignations').select('*', { count: 'exact' })
          .order('id').range(debut, fin),
      ),
    ])
    if (!courante()) return
    setMembres(lectureMembres.lignes)
    setDossiers(lectureDossiers.lignes)
    setAssignations(lectureAssignations.lignes)
    setLectureIncomplete(
      [lectureMembres, lectureDossiers, lectureAssignations]
        .find((l) => !l.complete)?.motif ?? null,
    )
    setLoading(false)
  }

  useEffect(() => { load() }, [monCabinetId])
  useEffect(() => {
    if (aConfirmer !== null || !focusARendre) return
    setFocusARendre(false)
    boutonCreer.current?.focus()
  }, [aConfirmer, focusARendre])

  async function ajouterMembre(e: FormEvent) {
    e.preventDefault()
    // La règle des mots de passe du projet, dite sous le champ, jugée avant tout appel : le service la ferait respecter de
    // toute façon (lib/recuperationMotDePasse.ts, un reflet de son réglage). Rien ne part.
    const refusRegle = refusDeLaRegle(password)
    if (refusRegle !== null) {
      setErreur(refusRegle)
      return
    }
    // Posé avant le `try` : dedans, le `return` du deuxième envoi sortirait par le `finally` et relâcherait le verrou du
    // premier, encore en cours. Relâché sans attendre la relecture : le formulaire se referme sur un succès.
    if (ajoutEnCours.current) return
    ajoutEnCours.current = true
    setEnregistrement(true)
    setErreur(null)
    // L'avis de l'ajout précédent s'efface : rien ne dit « a rejoint l'équipe » d'un ajout encore en vol. Une
    // confirmation restée ouverte cède aussi : elle nommait l'adresse d'un envoi précédent.
    setAvisAjout(null)
    setAConfirmer(null)
    try {
      await envoyerLAjout(email.trim(), password, role, false)
    } catch (err) {
      setErreur(messageErreur(err, 'Échec de la création du compte.'))
    } finally {
      ajoutEnCours.current = false
      setEnregistrement(false)
    }
  }

  // « Faire entrer dans l'équipe » (23Q2Q2-Q1) : le second appel, confirmé, sous le MÊME verrou que l'ajout — posé avant
  // le `try`, relâché dans le `finally` —, avec l'adresse, le mot de passe et le rôle du premier. La fenêtre reste ouverte
  // pendant l'appel, ses deux boutons en attente, puis se ferme : un refus se dit sous le formulaire, comme celui d'un
  // ajout, même s'il portait encore le marqueur.
  async function confirmerLEntree() {
    if (ajoutEnCours.current) return
    const demande = aConfirmer
    if (demande === null) return
    ajoutEnCours.current = true
    setEnregistrement(true)
    setErreur(null)
    try {
      await envoyerLAjout(demande.email, demande.password, demande.role, true)
    } catch (err) {
      setErreur(messageErreur(err, 'Échec de la création du compte.'))
    } finally {
      setAConfirmer(null)
      ajoutEnCours.current = false
      setEnregistrement(false)
    }
  }

  // L'appel de create-team-member, toujours sous le verrou de son appelant : l'ajout (`confirme` faux), ou l'entrée
  // confirmée d'un client de ce cabinet (`confirme` vrai, 23Q2Q2-Q1). L'adresse, le mot de passe et le rôle sont ceux qui
  // PARTENT : l'avis nomme l'adresse envoyée. Lève sur un refus, qui se dit.
  async function envoyerLAjout(adresse: string, motDePasse: string, roleChoisi: RoleCabinetAdmin, confirme: boolean) {
    const { data, error: invokeError } = await supabase.functions.invoke<{ ok?: boolean; compte?: string; error?: string }>(
      'create-team-member',
      { body: corpsDuMembre(adresse, motDePasse, roleChoisi, confirme) },
    )
    if (data?.error) throw new Error(data.error)
    if (invokeError) {
      // Le corps d'un refus ne se lit qu'une fois : sa copie pour le marqueur, l'original à `extraireErreurFonction`.
      const copie = copieDuRefus(invokeError)
      const message = await extraireErreurFonction(invokeError, 'Échec de la création du compte.')
      // Le marqueur ne vaut qu'au PREMIER appel : un appel déjà confirmé qui le rendrait encore ne rouvre pas la fenêtre
      // (aucune boucle), il se dit comme tout refus.
      if (!confirme && await refusAConfirmerLEntree(copie)) {
        setAConfirmer({ email: adresse, password: motDePasse, role: roleChoisi })
        return
      }
      // Sans réponse (connexion coupée) ou hors délai (504, 546), la fonction a pu créer le compte (relecture adverse du 13/12/2026) :
      // la liste se relit avant que le verrou se relâche — le cabinet y voit le membre s'il existe, au lieu de le recréer à l'aveugle
      // (comme l'onglet Accès).
      if (message === MOTS_DES_REFUS_DES_FONCTIONS.reseau || message === MOTS_DES_REFUS_DES_FONCTIONS.delai) await load()
      throw new Error(message)
    }
    setAvisAjout(avisDuMembreAjoute(adresse, compteDeLaReponse(data)))
    setEmail('')
    setPassword('')
    setRole('comptable')
    setAjout(false)
    load()
  }

  // RELIRE LES CHEFS JUSTE AVANT D'ÉCRIRE SUR SA PROPRE LIGNE (equipe#1) : la ligne de soi n'est libre que si la liste lue montre
  // un autre chef ; restée ouverte, elle peut le montrer encore quand il s'est rétrogradé ou retiré depuis, et le cabinet
  // perdait son dernier chef. Rend vrai quand un AUTRE chef du cabinet est lu en base, en entier ; sinon le dit et relit la
  // liste. Deux chefs qui se rétrogradent au même instant restent hors de portée de l'écran (la base seule le tiendrait).
  async function unAutreChefReste(): Promise<boolean> {
    const soi = session?.user.id
    const chefs = await lireTout<Pick<CabinetAdmin, 'user_id' | 'role'>>((debut, fin) =>
      supabase.from('cabinet_admins').select('user_id, role', { count: 'exact' })
        .eq('cabinet_id', monCabinetId!).eq('role', 'comptable_en_chef').order('user_id').range(debut, fin),
    )
    if (!chefs.complete) {
      window.alert(`Les chefs du cabinet n’ont pas pu être relus (${chefs.motif ?? 'lecture incomplète'}) : rien n’a été changé.`)
      return false
    }
    if (!chefs.lignes.some((c) => c.role === 'comptable_en_chef' && c.user_id !== soi)) {
      window.alert(SEUL_CHEF_DU_CABINET)
      await load()
      return false
    }
    return true
  }

  // Le rôle d'un membre : la mise à jour lit la ligne qu'elle a écrite — une ligne que la base écarte sans erreur (le membre
  // retiré entre-temps, ou refusé) laissait la liste se relire sur l'ancien rôle sans un mot. Sous son verrou, relâché après
  // la relecture ; visée dans CE cabinet, la clé de `cabinet_admins` étant (user_id, cabinet_id).
  async function changerRole(m: CabinetAdmin, nouveauRole: RoleCabinetAdmin) {
    if (!monCabinetId || roleEnCours.current) return
    roleEnCours.current = true
    setRoleEnVol(true)
    try {
      if (m.user_id === session?.user.id && nouveauRole !== 'comptable_en_chef' && !(await unAutreChefReste())) return
      const { data: ecrite, error } = await supabase.from('cabinet_admins').update({ role: nouveauRole })
        .eq('user_id', m.user_id).eq('cabinet_id', monCabinetId).select('user_id').maybeSingle()
      if (error || !ecrite) {
        // Une connexion coupée ne se dit pas « n'a pas été changé » : l'issue est inconnue (`echecDuGeste`).
        window.alert(finDePhrase(echecDuGeste(`Le rôle de ${m.email ?? 'ce membre'} n’a pas été changé`, error,
          'la base n’a rendu aucune ligne écrite — le membre a pu être retiré, ou la base a refusé')))
      }
      await load()
    } finally {
      roleEnCours.current = false
      setRoleEnVol(false)
    }
  }

  // Le retrait d'un membre : visé dans CE cabinet, la clé de `cabinet_admins` étant (user_id, cabinet_id) — par son seul
  // `user_id`, il retirait aussi le compte d'un autre cabinet que la RLS laisserait voir (un super-administrateur) ; il lit la
  // ligne retirée, et une ligne que la base écarte sans erreur se dit.
  async function retirer(m: CabinetAdmin) {
    if (!monCabinetId || retraitEnCours.current) return
    retraitEnCours.current = true
    setRetraitEnVol(true)
    try {
      if (!window.confirm(`Retirer ${m.email ?? 'ce membre'} du cabinet ? Son compte de connexion n'est pas supprimé, seul son accès l'est.`)) return
      if (m.user_id === session?.user.id && !(await unAutreChefReste())) return
      const { data: retire, error: erreurRetrait } = await supabase.from('cabinet_admins').delete()
        .eq('user_id', m.user_id).eq('cabinet_id', monCabinetId).select('user_id').maybeSingle()
      const error = erreurRetrait ?? (retire ? null : AUCUNE_LIGNE_RETIREE)
      // Le refus se dit sous sa phrase, jamais le message brut seul (relecture adverse du 12/12/2026 : « TypeError: Load failed »
      // au téléphone, ou « la ligne était déjà retirée… » sans dire de quoi) ; une coupure, l'issue inconnue (`echecDuGeste`).
      if (error) window.alert(finDePhrase(echecDuGeste(`${m.email ?? 'Ce membre'} n’a pas été retiré du cabinet`, error)))
      await load()
    } finally {
      retraitEnCours.current = false
      setRetraitEnVol(false)
    }
  }

  function dossiersAssignesA(userId: string): Set<string> {
    return new Set(assignations.filter((a) => a.user_id === userId).map((a) => a.dossier_id))
  }

  async function toggleAssignation(userId: string, dossierId: string, assigne: boolean) {
    // Le verrou des cases d'assignation, posé avant l'appel et relâché APRÈS la relecture : deux clics du même geste partaient
    // tous deux de l'état d'avant le premier, et la seconde insertion, refusée par l'unicité, disait « n'a pas pu être
    // ajoutée » d'une assignation faite.
    // Sur une liste lue en partie, rien ne s'écrit d'ici (la case est grisée) : un dossier ou une assignation peut manquer.
    if (assignationEnCours.current || lectureIncomplete !== null) return
    assignationEnCours.current = true
    setAssignationEnVol(true)
    try {
      // Refusée, l'assignation se DIT : la relecture remet la case comme avant, et sans un mot le comptable garderait —
      // ou n'aurait jamais — l'accès au dossier qu'on croit lui avoir retiré ou donné. Un retrait que la RLS écarte ne rend ni
      // erreur ni ligne : il lit la ligne retirée, et aucune ligne se dit aussi.
      let erreurAssignation: unknown = null
      if (assigne) {
        const { data: retiree, error } = await supabase.from('dossier_assignations').delete()
          .eq('user_id', userId).eq('dossier_id', dossierId).select('id').maybeSingle()
        erreurAssignation = error ?? (retiree ? null : AUCUNE_LIGNE_RETIREE)
      } else {
        const { error } = await supabase.from('dossier_assignations').insert({ user_id: userId, dossier_id: dossierId })
        erreurAssignation = error
      }
      if (erreurAssignation) {
        window.alert(finDePhrase(echecDuGeste(`L’assignation n’a pas pu être ${assigne ? 'retirée' : 'ajoutée'}`, erreurAssignation, 'refus de la base')))
      }
      await load()
    } finally {
      assignationEnCours.current = false
      setAssignationEnVol(false)
    }
  }

  return (
    <>
      <BandeauLecturePartielle
        quoi="L’équipe et ses affectations"
        motif={lectureIncomplete}
        consequence={
          'Un membre peut donc paraître affecté à aucun dossier alors qu’il l’est — et un accès qu’on ' +
          'ne voit pas ne se retire pas.'
        }
      />
      <div className="topbar">
        <h1>Équipe</h1>
        <button className="btn btn-primary btn-sm" onClick={() => setAjout(true)}>+ Ajouter un membre</button>
      </div>
      {monCabinetId && <DeuxFacteursDesComptes perimetre={{ genre: 'equipe', cabinetId: monCabinetId }} />}
      <p className="muted" style={{ marginTop: -12, marginBottom: 20 }}>
        Un comptable en chef voit tous les dossiers du cabinet ; un comptable ne voit que ceux qui lui
        sont assignés explicitement ci-dessous.
      </p>
      {avisAjout && <p role="status">{avisAjout}</p>}

      {/* Repliée en fiches sous 860 pixels de carte (08/10/2026) : le choix du rôle, le bouton des dossiers assignés et « Retirer »
          passaient derrière un défilement latéral que rien n'annonce — sur téléphone, et à 1 024 pixels avec les courriels du banc étendu
          (111 pixels de trop).
          `table-empilable-en-carte` rend aux fiches le jeu que la carte, sans marge, ne leur donne pas. */}
      <div className="card table-scroll tableau-adaptable" style={{ padding: 0 }}>
        {loading ? (
          <p className="muted" style={{ padding: 20 }}>Chargement…</p>
        ) : (
          <table className="table-empilable table-empilable-en-carte">
            <thead>
              <tr>
                <th>Email</th>
                <th>Rôle</th>
                <th>Dossiers assignés</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {membres.map((m) => {
                // LE SEUL CHEF NE SE RETIRE PAS ET NE SE RÉTROGRADE PAS D'ICI (la relecture du cabinet neuf, 02/12/2026) : le premier
                // jour, le chef est seul dans l'équipe, et « Retirer » ou « Comptable » sur sa propre ligne lui ôtaient l'équipe,
                // l'apparence et tous les dossiers, sans retour possible depuis le cabinet. Sa propre ligne se fige donc tant
                // qu'aucun AUTRE chef n'est lu, sur une liste lue en entier : partielle, on ne sait pas, et elle reste figée.
                const soiSansAutreChef = m.user_id === session?.user.id
                  && (lectureIncomplete !== null || !membres.some((x) => x.role === 'comptable_en_chef' && x.user_id !== m.user_id))
                return (
                <tr key={m.user_id}>
                  {/* Une `div` : repliée, la cellule est une rangée flex, et « (vous) » serait une pièce à part. */}
                  <td data-libelle="Email"><div>{m.email ?? '—'} {m.user_id === session?.user.id && <span className="muted">(vous)</span>}</div></td>
                  <td data-libelle="Rôle">
                    <select
                      value={m.role}
                      disabled={soiSansAutreChef || roleEnVol}
                      onChange={(e) => { void changerRole(m, e.target.value as RoleCabinetAdmin) }}
                      aria-label={`Rôle actuel : ${LIBELLE_DU_ROLE[m.role]}`}
                      // maxWidth 100% : sans ça un <select> prend la largeur de sa plus longue option
                      // ("Comptable en chef") indépendamment de sa cellule — sur mobile, où
                      // table-layout:fixed serre les colonnes, ça le faisait déborder par-dessus la
                      // colonne suivante ("Dossiers assignés") au lieu de s'y contenir.
                      style={{ border: '1px solid var(--color-border)', borderRadius: 8, padding: '4px 6px', maxWidth: '100%' }}
                    >
                      <option value="comptable_en_chef">Comptable en chef</option>
                      <option value="comptable">Comptable</option>
                    </select>
                  </td>
                  <td data-libelle="Dossiers assignés">
                    {m.role === 'comptable_en_chef' ? (
                      <span className="muted">Tous (chef)</span>
                    ) : (
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => setGestionDossiersDe(m)}>
                        {accorder(dossiersAssignesA(m.user_id).size, 'dossier')} — gérer
                      </button>
                    )}
                  </td>
                  <td className="td-actions">
                    {soiSansAutreChef
                      ? <span className="muted">{SEUL_CHEF_DU_CABINET}</span>
                      : <button type="button" className="btn btn-danger btn-sm" disabled={retraitEnVol} onClick={() => { void retirer(m) }}>Retirer</button>}
                  </td>
                </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      {ajout && (
        <div style={overlayStyle}>
          <CarteDeFenetre fermeture={{ fermer: fermerLAjout, enCours: enregistrement || aConfirmer !== null, saisieModifiee: email !== '' || password !== '' ? 'le membre en cours de saisie' : null }} className="card" role="dialog" aria-modal="true" aria-labelledby="fenetre-membre-equipe" style={{ width: 'min(420px, 92vw)' }}>
            <h2 id="fenetre-membre-equipe" style={{ marginTop: 0 }}>Ajouter un membre de l'équipe</h2>
            <form onSubmit={ajouterMembre}>
              <div className="field">
                <label htmlFor="eq-email">Email</label>
                <input id="eq-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="eq-password">Mot de passe</label>
                {/* En clair : le chef le communique. `new-password` dit au navigateur qu'il s'agit d'un mot de passe neuf : il n'y
                    propose aucun de ceux qu'il a enregistrés. */}
                <input
                  id="eq-password" type="text" required minLength={LONGUEUR_MINIMALE_MOT_DE_PASSE} autoComplete="new-password"
                  aria-describedby="eq-password-regle" value={password} onChange={(e) => setPassword(e.target.value)}
                />
                <span className="muted" id="eq-password-regle">{REGLE_DU_MOT_DE_PASSE}</span>
              </div>
              <div className="field">
                <label htmlFor="eq-role">Rôle</label>
                <select id="eq-role" value={role} onChange={(e) => setRole(e.target.value as RoleCabinetAdmin)}>
                  <option value="comptable">Comptable (dossiers assignés seulement)</option>
                  <option value="comptable_en_chef">Comptable en chef (tous les dossiers)</option>
                </select>
              </div>
              {erreur && <p className="error-text">{erreur}</p>}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
                {/* Pendant la confirmation de l'entrée d'un client (23Q2Q2-Q1), le formulaire attend sa réponse. */}
                <button type="button" className="btn btn-outline" onClick={fermerLAjout} disabled={enregistrement || aConfirmer !== null}>Annuler</button>
                <button ref={boutonCreer} type="submit" className="btn btn-primary" disabled={enregistrement || aConfirmer !== null}>
                  {enregistrement ? 'Création…' : 'Créer le compte'}
                </button>
              </div>
            </form>
          </CarteDeFenetre>
        </div>
      )}

      {/* La confirmation de l'entrée dans l'équipe d'un client de ce cabinet (23Q2Q2-Q1) : une fenêtre de la page, jamais
          `window.confirm` — elle nomme l'adresse et le rôle tels qu'ils partiront, et ce que la personne perd. « Annuler »
          n'envoie rien, et laisse le formulaire rempli. */}
      {aConfirmer && (() => {
        const confirmation = confirmationDeLEntree(aConfirmer.email, aConfirmer.role)
        return (
          <ConfirmationArticle
            titre={confirmation.titre} boutonLabel={confirmation.bouton} occupe={enregistrement} refus={null} erreur={null}
            onConfirmer={() => { void confirmerLEntree() }}
            onAnnuler={() => { setFocusARendre(true); setAConfirmer(null) }}
          >
            <p>
              {confirmation.adresse.avant}<strong className="courriel">{confirmation.adresse.adresse}</strong>{confirmation.adresse.apres}
            </p>
            {confirmation.paragraphes.map((p) => <p key={p}>{p}</p>)}
          </ConfirmationArticle>
        )
      })()}

      {gestionDossiersDe && (
        <div style={overlayStyle}>
          <CarteDeFenetre fermeture={{ fermer: () => setGestionDossiersDe(null), enCours: false, saisieModifiee: null }} className="card" role="dialog" aria-modal="true" aria-labelledby="fenetre-dossiers-assignes" style={{ width: 'min(420px, 92vw)', maxHeight: '80vh', overflowY: 'auto' }}>
            <h2 id="fenetre-dossiers-assignes" style={{ marginTop: 0 }}>Dossiers assignés à {gestionDossiersDe.email}</h2>
            {/* Comme l'onglet Accès : sur une liste lue en partie, les cases se grisent — une affectation qu'on ne voit pas ne se
                juge pas, et le bandeau de la page dit ce qui manque. */}
            {lectureIncomplete !== null && (
              <p className="muted" role="note">
                L’équipe et ses affectations n’ont pas été lues en entier : les affectations ne se changent pas d’ici avant sa relecture.
              </p>
            )}
            {dossiers.length === 0 ? (
              <p className="muted">{lectureIncomplete !== null ? 'Aucun dossier lu.' : 'Aucun dossier dans ce cabinet.'}</p>
            ) : (
              <div>
                {dossiers.map((d) => {
                  const assigne = dossiersAssignesA(gestionDossiersDe.user_id).has(d.id)
                  return (
                    <label key={d.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0' }}>
                      <input
                        type="checkbox"
                        checked={assigne}
                        disabled={assignationEnVol || lectureIncomplete !== null}
                        onChange={() => { void toggleAssignation(gestionDossiersDe.user_id, d.id, assigne) }}
                      />
                      {d.nom}
                    </label>
                  )
                })}
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
              <button type="button" className="btn btn-primary" onClick={() => setGestionDossiersDe(null)}>Terminé</button>
            </div>
          </CarteDeFenetre>
        </div>
      )}
    </>
  )
}

const overlayStyle: CSSProperties = {
  position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50, padding: 20,
}
