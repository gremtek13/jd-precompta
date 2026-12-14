import { saisieDiffere } from '../lib/clavierDesFenetres'
import CarteDeFenetre from '../components/CarteDeFenetre'
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { estimerCoutUsd, formatUsd } from '../lib/coutsApi'
import { genererExportCabinet } from '../lib/exportCabinet'
import ConfirmationSuppression from '../components/ConfirmationSuppression'
import RestaurationCard from './RestaurationCard'
import { extraireErreurFonction, MOTS_DES_REFUS_DES_FONCTIONS } from '../lib/invokeErreur'
import { copieDuRefus } from '../lib/creationDesComptes'
import { chefAConfirmerDuRefus, corpsDeLaSuppression, descriptionDeLaSuppressionAvecSonChef } from '../lib/suppressionDuCabinet'
import { lireTout } from '../lib/lectureComplete'
import { formatDate } from '../lib/format'
import { messageErreur } from '../lib/messageErreur'
import {
  CONSIGNE_DU_PREMIER_MOT_DE_PASSE, LONGUEUR_MINIMALE_MOT_DE_PASSE, REGLE_DU_MOT_DE_PASSE, refusDeLaRegle,
} from '../lib/recuperationMotDePasse'
import BandeauLecturePartielle from '../components/BandeauLecturePartielle'
import { OPTIONS_DES_CABINETS_PREVUES } from '../lib/modulesDuCabinet'
import OptionsDesCabinets from './OptionsDesCabinets'
import { plafondsParCabinet, type LignePlafonds } from '../lib/plafondsDeLAssistant'
import {
  CONSOMMATION_TENUE_PAR_LA_FONCTION, consommationsParCabinet, debutDuMoisUtc, type LigneConsommation,
} from '../lib/consommationDeLAssistant'
import type { LectureComplete, TrancheLue } from '../lib/lectureComplete'
import { useDerniereLecture } from '../lib/derniereLecture'
import { accorder, accorderLeGroupe } from '../lib/pluriel'

interface CabinetApercu {
  id: string
  nom: string
  couleur_primaire: string | null
  logo_storage_path: string | null
  nb_dossiers: number
  nb_admins: number
  nb_clients: number
  created_at: string
  // Consommation de l'agent comptable (Claude/Bedrock, voir lib/coutsApi.ts) cumulée sur tous les
  // dossiers du cabinet — 0 tant qu'aucune conversation n'a été enregistrée depuis l'ajout de ce
  // suivi (voir migration agent_conversations_tokens), jamais une facture AWS exacte. Le drapeau de la consommation levé
  // (ASSIST-Q1), c'est la somme du journal que la fonction tient, depuis sa mise en service.
  tokens_entree: number
  tokens_sortie: number
  // Même calcul que tokens_entree/tokens_sortie, mais restreint au mois calendaire en cours (UTC) —
  // c'est ce total, pas le cumul depuis toujours, que compare le plafond IA (voir migration
  // cabinets_plafond_ia et agent-comptable, verifierPlafondCabinet) contre les deux seuils ci-dessous.
  cout_mois_usd: number
  // Seuils du plafond IA (voir migration cabinets_plafond_ia) — null = pas de plafond configuré sur
  // ce seuil. Alerte : signale sans bloquer. Blocage : refuse toute nouvelle question de l'agent tant
  // que le mois en cours n'est pas terminé.
  limite_ia_alerte_usd: number | null
  limite_ia_blocage_usd: number | null
  // Faux quand les plafonds de ce cabinet n'ont pas été lus (la fonction ne l'a pas rendu, ou une valeur illisible) : l'écran
  // les dit illisibles et n'offre pas « Plafond IA » — un formulaire prérempli de vide effacerait un plafond (OPT1-Q3).
  plafonds_lus: boolean
}

// Réservée au(x) super-admin(s) (voir AuthContext.isSuperAdmin, résolu via le RPC is_super_admin()) —
// vue d'ensemble de tous les comptes master (cabinets) de la plateforme, plus la création d'un
// nouveau cabinet (voir create-cabinet, la seule écriture possible depuis cet écran — changer la
// charte graphique d'un cabinet existant reste un accès direct en base). Un cabinet créé ici reçoit
// aussitôt son premier comptable en chef : un cabinet sans personne pour s'y connecter ne sert à rien.
export default function SuperAdminPage() {
  const [cabinets, setCabinets] = useState<CabinetApercu[]>([])
  const [lectureIncomplete, setLectureIncomplete] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const [ajout, setAjout] = useState(false)
  const [nom, setNom] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [enregistrement, setEnregistrement] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  // Verrou d'exécution de la création, en `useRef` : `setEnregistrement(true)` ne prend effet qu'au rendu suivant, donc
  // deux soumissions du même rendu appelaient deux fois `create-cabinet` — le second crée son cabinet, bute sur l'adresse
  // que le premier vient d'inscrire, le retire (la compensation de la fonction) et répond une ERREUR sur une création
  // réussie. La compensation, elle, reste nécessaire : une adresse déjà inscrite ailleurs, ou deux postes qui créent le
  // même cabinet, passent sans qu'aucun verrou d'écran les voie.
  const creationEnCours = useRef(false)

  const [aSupprimer, setASupprimer] = useState<CabinetApercu | null>(null)
  // CABNEUF-Q1 (A) : l'adresse du comptable en chef que `delete-cabinet` demande de confirmer (un cabinet sans dossier, son chef
  // seul membre) ; tapée, elle part au second appel. Nulle tant que la fonction ne l'a pas nommée.
  const [chefAConfirmer, setChefAConfirmer] = useState<string | null>(null)
  // Verrou de la suppression, en `useRef` (relecture adverse du 12/12/2026) : `enCours` ne grise le bouton qu'au rendu suivant,
  // et deux clics du même rendu envoyaient deux demandes — la seconde disait l'échec d'une suppression faite.
  const suppressionVerrou = useRef(false)
  const [suppressionEnCours, setSuppressionEnCours] = useState(false)
  const [suppressionErreur, setSuppressionErreur] = useState<string | null>(null)
  // Ce que `delete-cabinet` dit d'un logo resté dans le seau PUBLIC, toujours servi par son adresse : la ligne est partie,
  // la fenêtre se ferme, et la phrase reste au-dessus de la liste (relecture adverse du 12/12/2026).
  const [suppressionAvertissement, setSuppressionAvertissement] = useState<string | null>(null)

  // Export en cours pour au plus un cabinet à la fois (un export lit potentiellement des dizaines de
  // fichiers, inutile d'en permettre plusieurs en parallèle depuis le même écran) — l'id du cabinet
  // sert de clé pour savoir quelle ligne afficher "en cours", et le texte de progression accompagne.
  const [exportEnCours, setExportEnCours] = useState<string | null>(null)
  const [exportProgression, setExportProgression] = useState<{ fait: number; total: number } | null>(null)
  const [exportErreur, setExportErreur] = useState<string | null>(null)

  const [plafondEdit, setPlafondEdit] = useState<CabinetApercu | null>(null)
  const [plafondAlerte, setPlafondAlerte] = useState('')
  const [plafondBlocage, setPlafondBlocage] = useState('')
  const [plafondEnregistrement, setPlafondEnregistrement] = useState(false)
  const [plafondErreur, setPlafondErreur] = useState<string | null>(null)
  const plafondVerrou = useRef(false)

  // La clé de relecture des modules des cabinets (OPT4) : un cabinet créé ou supprimé change la liste qu'ils lisent.
  const [relectureDesOptions, setRelectureDesOptions] = useState(0)

  // Seule la dernière lecture partie écrit : une relecture plus ancienne, revenue après, ne remplace rien (lib/derniereLecture.ts).
  const commencerLecture = useDerniereLecture()
  async function load() {
    const courante = commencerLecture()
    setLoading(true)
    // CET ÉCRAN LIT TOUT LE PARC, tous cabinets confondus : c'est la lecture la plus large du
    // projet, et `agent_conversations` grandit d'une ligne à chaque message de l'assistant — donc
    // plus vite que tout le reste. Tronquée, elle ne vide pas le compteur de coût IA, elle le
    // SOUS-ESTIME, ce qui est précisément la façon dont un plafond cesse de protéger.
    // `cabinet_admins` et `memberships` n'ont pas toutes deux de colonne `id` : on trie sur une
    // colonne réellement présente, et `id` là où elle existe (voir CLES_PRIMAIRES).
    // LES PLAFONDS DE L'ASSISTANT (OPT1-Q3, en production depuis le 20/11/2026) : les rôles de l'API ne lisent plus ces deux
    // colonnes de la table ; `plafonds_de_l_assistant()` les rend au super-administrateur, cabinet par cabinet, lue en entier
    // comme le reste.
    // LE JOURNAL DE CONSOMMATION DE L'ASSISTANT (ASSIST-Q1, `CONSOMMATION_TENUE_PAR_LA_FONCTION`) : le drapeau levé, la
    // consommation ne se lit plus dans les lignes que l'assistant recopie (`agent_conversations`), mais dans le journal que la
    // fonction tient, par `consommation_de_l_assistant(p_depuis)` — des sommes par cabinet, depuis toujours et depuis le premier
    // instant du mois UTC, la frontière même du plafond. Baissé, la lecture d'hier.
    // Mois calendaire UTC en cours — même frontière que verifierPlafondCabinet côté agent-comptable,
    // pour que le total affiché ici corresponde exactement à ce que le plafond compare.
    const debutMoisIso = debutDuMoisUtc(new Date())
    const nonLue = <T,>(): Promise<LectureComplete<T>> => Promise.resolve({ lignes: [], complete: true, motif: null })
    const [lectureCabinets, lectureDossiers, lectureAdmins, lectureMemberships, lectureUsage, lecturePlafonds, lectureConsommations] = await Promise.all([
      lireTout<{ id: string; nom: string; couleur_primaire: string | null; logo_storage_path: string | null; created_at: string }>((debut, fin) =>
        supabase.from('cabinets').select('id, nom, couleur_primaire, logo_storage_path, created_at', { count: 'exact' })
          .order('created_at').order('id').range(debut, fin),
      ),
      lireTout<{ id: string; cabinet_id: string }>((debut, fin) =>
        supabase.from('dossiers').select('id, cabinet_id', { count: 'exact' }).order('id').range(debut, fin),
      ),
      lireTout<{ cabinet_id: string }>((debut, fin) =>
        supabase.from('cabinet_admins').select('cabinet_id, user_id', { count: 'exact' }).order('user_id').range(debut, fin),
      ),
      lireTout<{ dossier_id: string }>((debut, fin) =>
        supabase.from('memberships').select('dossier_id, id', { count: 'exact' }).order('id').range(debut, fin),
      ),
      // Uniquement les messages assistant (voir AssistantTab.enregistrer) : seuls eux déclenchent un
      // appel Bedrock facturé, un message user n'a jamais de tokens_entree/tokens_sortie renseignés.
      // created_at sert à isoler le mois calendaire en cours (voir tokensEntreeMois plus bas), en plus
      // du cumul depuis toujours déjà affiché.
      CONSOMMATION_TENUE_PAR_LA_FONCTION
        ? nonLue<{ dossier_id: string; tokens_entree: number | null; tokens_sortie: number | null; created_at: string }>()
        : lireTout<{ dossier_id: string; tokens_entree: number | null; tokens_sortie: number | null; created_at: string }>((debut, fin) =>
          supabase.from('agent_conversations').select('dossier_id, tokens_entree, tokens_sortie, created_at, id', { count: 'exact' })
            .eq('role', 'assistant').order('id').range(debut, fin),
        ),
      lireTout<LignePlafonds>(async (debut, fin) => {
        const r: TrancheLue<LignePlafonds> = await supabase.rpc('plafonds_de_l_assistant', undefined, { count: 'exact' })
          .order('cabinet_id').range(debut, fin)
        if (r.error) return { data: null, error: r.error, count: r.count }
        return { data: r.data ?? [], error: null, count: r.count }
      }),
      CONSOMMATION_TENUE_PAR_LA_FONCTION
        ? lireTout<LigneConsommation>(async (debut, fin) => {
          // Le nom en toutes lettres : les gardes du dépôt (verrous, tri total) lisent la porte qu'un appel emprunte.
          const r: TrancheLue<LigneConsommation> = await supabase.rpc('consommation_de_l_assistant', { p_depuis: debutMoisIso }, { count: 'exact' })
            .order('cabinet_id').range(debut, fin)
          if (r.error) return { data: null, error: r.error, count: r.count }
          return { data: r.data ?? [], error: null, count: r.count }
        })
        : nonLue<LigneConsommation>(),
    ])
    if (!courante()) return
    const plafonds = plafondsParCabinet(lecturePlafonds.lignes)
    const consommations = consommationsParCabinet(lectureConsommations.lignes)

    const cabinetParDossier = new Map((lectureDossiers.lignes as { id: string; cabinet_id: string }[]).map((d) => [d.id, d.cabinet_id]))

    const nbDossiers = new Map<string, number>()
    for (const d of lectureDossiers.lignes as { cabinet_id: string }[]) {
      nbDossiers.set(d.cabinet_id, (nbDossiers.get(d.cabinet_id) ?? 0) + 1)
    }
    const nbAdmins = new Map<string, number>()
    for (const a of lectureAdmins.lignes as { cabinet_id: string }[]) {
      nbAdmins.set(a.cabinet_id, (nbAdmins.get(a.cabinet_id) ?? 0) + 1)
    }
    // Un client est rattaché à un dossier, pas directement à un cabinet — on passe par la carte
    // dossier → cabinet construite ci-dessus pour les compter au bon endroit.
    const nbClients = new Map<string, number>()
    for (const m of lectureMemberships.lignes as { dossier_id: string }[]) {
      const cabinetId = cabinetParDossier.get(m.dossier_id)
      if (cabinetId) nbClients.set(cabinetId, (nbClients.get(cabinetId) ?? 0) + 1)
    }
    // Même logique que nbClients : un message d'agent est rattaché à un dossier, agrégé ici au
    // niveau du cabinet auquel ce dossier appartient — une fois pour le cumul depuis toujours, une
    // fois restreint au mois en cours (celui que compare le plafond).
    const tokensEntree = new Map<string, number>()
    const tokensSortie = new Map<string, number>()
    const tokensEntreeMois = new Map<string, number>()
    const tokensSortieMois = new Map<string, number>()
    for (const u of lectureUsage.lignes as { dossier_id: string; tokens_entree: number | null; tokens_sortie: number | null; created_at: string }[]) {
      const cabinetId = cabinetParDossier.get(u.dossier_id)
      if (!cabinetId) continue
      tokensEntree.set(cabinetId, (tokensEntree.get(cabinetId) ?? 0) + (u.tokens_entree ?? 0))
      tokensSortie.set(cabinetId, (tokensSortie.get(cabinetId) ?? 0) + (u.tokens_sortie ?? 0))
      if (u.created_at >= debutMoisIso) {
        tokensEntreeMois.set(cabinetId, (tokensEntreeMois.get(cabinetId) ?? 0) + (u.tokens_entree ?? 0))
        tokensSortieMois.set(cabinetId, (tokensSortieMois.get(cabinetId) ?? 0) + (u.tokens_sortie ?? 0))
      }
    }
    // Le journal de la fonction (drapeau levé) : ses sommes telles qu'elle les rend, cabinet par cabinet.
    for (const [cabinetId, c] of consommations.carte) {
      tokensEntree.set(cabinetId, c.tokensEntree)
      tokensSortie.set(cabinetId, c.tokensSortie)
      tokensEntreeMois.set(cabinetId, c.tokensEntreeDuMois)
      tokensSortieMois.set(cabinetId, c.tokensSortieDuMois)
    }

    setCabinets((lectureCabinets.lignes as {
      id: string; nom: string; couleur_primaire: string | null; logo_storage_path: string | null; created_at: string
    }[]).map((c) => ({
      ...c,
      limite_ia_alerte_usd: plafonds.get(c.id)?.limite_ia_alerte_usd ?? null,
      limite_ia_blocage_usd: plafonds.get(c.id)?.limite_ia_blocage_usd ?? null,
      plafonds_lus: plafonds.has(c.id),
      nb_dossiers: nbDossiers.get(c.id) ?? 0,
      nb_admins: nbAdmins.get(c.id) ?? 0,
      nb_clients: nbClients.get(c.id) ?? 0,
      tokens_entree: tokensEntree.get(c.id) ?? 0,
      tokens_sortie: tokensSortie.get(c.id) ?? 0,
      cout_mois_usd: estimerCoutUsd(tokensEntreeMois.get(c.id) ?? 0, tokensSortieMois.get(c.id) ?? 0),
    })))
    // `agent_conversations` grandit d'une ligne par message, donc plus vite que tout le reste :
    // tronquée, elle ne VIDE pas le compteur de coût, elle le sous-estime.
    // Une somme du journal qui ne se lit pas rend la lecture partielle : jamais un zéro deviné.
    setLectureIncomplete(
      [lectureCabinets, lectureDossiers, lectureAdmins, lectureMemberships, lectureUsage, lecturePlafonds, lectureConsommations]
        .find((l) => !l.complete)?.motif
        ?? (consommations.illisibles.length > 0
          ? `la consommation de ${accorder(consommations.illisibles.length, 'cabinet')} ne se lit pas`
          : null),
    )
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  // « Annuler », Échap ou la création réussie (relecture adverse du 12/12/2026) : la fenêtre se ferme sur une saisie vidée. Le
  // mot de passe est en clair (le super-administrateur le communique) : gardé, il réapparaissait au prochain « + Nouveau cabinet »,
  // sous les yeux de qui regarde l'écran, avec le refus d'un essai d'avant.
  function fermerLaCreation() {
    setAjout(false)
    setNom('')
    setEmail('')
    setPassword('')
    setErreur(null)
  }

  async function creerCabinet(e: FormEvent) {
    e.preventDefault()
    // La règle des mots de passe du projet, dite sous le champ, jugée avant tout appel : un refus du service viendrait
    // après l'écriture du cabinet, que la fonction retire alors (lib/recuperationMotDePasse.ts, un reflet du réglage).
    const refusRegle = refusDeLaRegle(password)
    if (refusRegle !== null) {
      setErreur(refusRegle)
      return
    }
    // Posé avant le `try` : dedans, le `return` du deuxième envoi sortirait par le `finally` et relâcherait le verrou du
    // premier, encore en cours. Relâché sans attendre la relecture : le formulaire se referme sur un succès.
    if (creationEnCours.current) return
    creationEnCours.current = true
    setEnregistrement(true)
    setErreur(null)
    try {
      const { data, error: invokeError } = await supabase.functions.invoke<{ ok?: boolean; error?: string }>('create-cabinet', {
        body: { nom: nom.trim(), email: email.trim(), password },
      })
      if (data?.error || invokeError) {
        const refus = data?.error ?? await extraireErreurFonction(invokeError, "Échec de la création du cabinet.")
        // UNE RÉPONSE QUI NE REVIENT PAS N'EST PAS UN REFUS (relecture adverse du 12/12/2026) : la demande a pu atteindre la
        // fonction, et le cabinet être créé avec son chef. « Recommencer » sous la même adresse se heurterait à « Un compte existe
        // déjà… » — dit d'un compte que cette demande vient de créer. L'écran le dit, et relit la liste.
        if (refus === MOTS_DES_REFUS_DES_FONCTIONS.reseau || refus === MOTS_DES_REFUS_DES_FONCTIONS.delai) {
          setErreur(`La réponse du serveur n’est pas revenue : le cabinet « ${nom.trim()} » a peut-être été créé, avec son comptable en chef. La liste des cabinets est relue : vérifiez-la avant de recommencer.`)
          load()
          return
        }
        setErreur(refus)
        return
      }
      fermerLaCreation()
      load()
      setRelectureDesOptions((n) => n + 1)
    } finally {
      creationEnCours.current = false
      setEnregistrement(false)
    }
  }

  // Réservée aux cabinets déjà vides (voir delete-cabinet) — la contrainte de clé étrangère fait déjà
  // tout le travail de garde-fou, cette fonction ne fait que relayer son message d'erreur.
  async function supprimerCabinet() {
    if (!aSupprimer || suppressionVerrou.current) return
    suppressionVerrou.current = true
    setSuppressionEnCours(true)
    setSuppressionErreur(null)
    setSuppressionAvertissement(null)
    try {
      const { data, error: invokeError } = await supabase.functions.invoke<{ ok?: boolean; error?: string; avertissement?: unknown }>('delete-cabinet', {
        body: corpsDeLaSuppression(aSupprimer.id, chefAConfirmer),
      })
      if (data?.error || invokeError) {
        // La copie avant `extraireErreurFonction`, qui lit l'original : le refus qui nomme le chef ouvre sa confirmation.
        const copie = copieDuRefus(invokeError)
        const refus = data?.error ?? await extraireErreurFonction(invokeError, 'Échec de la suppression.')
        const chef = await chefAConfirmerDuRefus(copie)
        if (chef !== null && chef !== chefAConfirmer) {
          setChefAConfirmer(chef)
          return
        }
        // UNE RÉPONSE QUI NE REVIENT PAS N'EST PAS UN REFUS (relecture adverse du 13/12/2026, comme `creerCabinet`) : la suppression a
        // pu aboutir. La fenêtre se ferme — rouverte sur un cabinet peut-être parti, un second clic dirait « introuvable » —, la
        // liste se relit, et l'écran le dit.
        if (refus === MOTS_DES_REFUS_DES_FONCTIONS.reseau || refus === MOTS_DES_REFUS_DES_FONCTIONS.delai) {
          setSuppressionAvertissement(`La réponse du serveur n’est pas revenue : le cabinet « ${aSupprimer.nom} » a peut-être été supprimé. La liste des cabinets est relue : vérifiez-la avant de recommencer.`)
          setASupprimer(null); setChefAConfirmer(null)
          load()
          setRelectureDesOptions((n) => n + 1)
          return
        }
        setSuppressionErreur(refus)
        return
      }
      setSuppressionAvertissement(typeof data?.avertissement === 'string' && data.avertissement.trim() !== '' ? data.avertissement : null)
      setASupprimer(null); setChefAConfirmer(null)
      load()
      setRelectureDesOptions((n) => n + 1)
    } finally {
      suppressionVerrou.current = false
      setSuppressionEnCours(false)
    }
  }

  function ouvrirPlafond(c: CabinetApercu) {
    setPlafondEdit(c)
    setPlafondAlerte(c.limite_ia_alerte_usd != null ? String(c.limite_ia_alerte_usd) : '')
    setPlafondBlocage(c.limite_ia_blocage_usd != null ? String(c.limite_ia_blocage_usd) : '')
    setPlafondErreur(null)
  }

  // Écriture directe (voir migration cabinets_plafond_ia) : la politique cabinets_update
  // (est_chef_du_cabinet, qui inclut déjà is_super_admin()) autorise un super-admin à modifier
  // n'importe quel cabinet sans RLS dédiée. Un champ vidé remet le seuil correspondant à "pas de
  // plafond" (null), jamais 0 (qui bloquerait/alerterait immédiatement au moindre usage).
  async function enregistrerPlafond(e: FormEvent) {
    e.preventDefault()
    if (!plafondEdit) return
    const alerte = plafondAlerte.trim() === '' ? null : Number(plafondAlerte)
    const blocage = plafondBlocage.trim() === '' ? null : Number(plafondBlocage)
    if ((alerte != null && (Number.isNaN(alerte) || alerte < 0)) || (blocage != null && (Number.isNaN(blocage) || blocage < 0))) {
      setPlafondErreur('Les seuils doivent être des montants positifs (ou vides pour ne fixer aucun plafond).')
      return
    }
    if (alerte != null && blocage != null && alerte > blocage) {
      setPlafondErreur("Le seuil d'alerte doit être inférieur ou égal au seuil de blocage.")
      return
    }
    if (plafondVerrou.current) return
    plafondVerrou.current = true
    setPlafondEnregistrement(true)
    setPlafondErreur(null)
    try {
      // La ligne écrite se relit (relecture adverse du 12/12/2026) : une mise à jour que la base écarte ne lève rien et rend
      // zéro ligne, que l'écran disait enregistrée ; le message de la base passe par `messageErreur`, jamais tel quel.
      const { data: ecrite, error: updateError } = await supabase.from('cabinets')
        .update({ limite_ia_alerte_usd: alerte, limite_ia_blocage_usd: blocage })
        .eq('id', plafondEdit.id)
        .select('id').maybeSingle()
      if (updateError) {
        setPlafondErreur(messageErreur(updateError, 'Le plafond n’a pas été enregistré.'))
        return
      }
      if (!ecrite) {
        setPlafondErreur('Le plafond n’a pas été enregistré : la base n’a rendu aucune ligne (le cabinet a pu être supprimé entre-temps). Rechargez la page avant de recommencer.')
        return
      }
      setPlafondEdit(null)
      load()
    } finally {
      plafondVerrou.current = false
      setPlafondEnregistrement(false)
    }
  }

  // Un ZIP par cabinet, un sous-dossier par dossier client, sur toute leur histoire (voir
  // lib/exportCabinet.ts) — utile notamment avant de vider un cabinet en vue de sa suppression, mais
  // pas réservé à ce cas : n'importe quel export ponctuel de tout un cabinet.
  async function exporterCabinet(c: CabinetApercu) {
    setExportEnCours(c.id)
    setExportErreur(null)
    setExportProgression({ fait: 0, total: c.nb_dossiers })
    try {
      const { manquantes } = await genererExportCabinet(c.id, c.nom, (fait, total) => setExportProgression({ fait, total }))
      // L'archive est téléchargée, mais incomplète : des pièces figurent dans les récapitulatifs sans
      // que leur fichier ait pu être récupéré. Le dire, plutôt que de laisser croire à un export
      // intégral — c'est justement l'export qu'on fait avant de supprimer un cabinet.
      if (manquantes.length > 0) {
        setExportErreur(`Export de "${c.nom}" terminé, mais ${accorderLeGroupe(manquantes.length, 'fichier[s] [manque|manquent]')} à l'archive : ${manquantes.slice(0, 3).join(', ')}${manquantes.length > 3 ? '…' : ''}. Chaque récapitulatif concerné les liste dans son onglet « Pièces manquantes ».`)
      }
    } catch (err) {
      setExportErreur(`Export de "${c.nom}" : ${messageErreur(err, 'échec.')}`)
    } finally {
      setExportEnCours(null)
      setExportProgression(null)
    }
  }

  return (
    <>
      <BandeauLecturePartielle
        quoi="Les cabinets, leurs dossiers et l’usage de l’IA"
        accord="lus"
        motif={lectureIncomplete}
        consequence={
          'Les compteurs ci-dessous portent donc sur une partie des données — et un coût IA tronqué ' +
          'est SOUS-ESTIMÉ, ce qui est la façon exacte dont un plafond cesse de protéger.'
        }
      />
      <div className="topbar">
        <h1>Comptes master</h1>
        <button className="btn btn-primary btn-sm" onClick={() => setAjout(true)}>+ Nouveau cabinet</button>
      </div>
      <p className="muted" style={{ marginTop: -12, marginBottom: 20 }}>
        Vue d'ensemble de tous les cabinets de la plateforme (le tien inclus). Changer la charte
        graphique d'un cabinet existant reste un accès direct en base, jamais un formulaire ici — seule
        la création d'un nouveau cabinet (avec son premier comptable en chef) passe par ce bouton. Le
        coût estimé ne couvre que l'agent comptable (Claude via Amazon Bedrock, voir AssistantTab) —
        pas les autres API payantes de l'appli (Textract pour l'OCR des pièces, notamment) — et reste
        un ordre de grandeur, jamais la facture AWS exacte.
      </p>

      {exportErreur && <p className="error-text">{exportErreur}</p>}
      {suppressionAvertissement && <p className="error-text" role="status">{suppressionAvertissement}</p>}

      {/* Repliée en fiches sous 860 pixels de carte (08/10/2026) : dix colonnes et trois boutons par cabinet — « Plafond IA »,
          « Exporter », « Supprimer » — ne tiennent pas dans un ordinateur de 1 024 pixels, où ils passaient derrière un défilement
          latéral. Les colonnes masquées sur téléphone le restent. `table-empilable-en-carte` rend aux fiches le jeu que la carte,
          sans marge, ne leur donne pas. */}
      <div className="card table-scroll" style={{ padding: 0 }}>
        {loading ? (
          <p className="muted" style={{ padding: 20 }}>Chargement…</p>
        ) : cabinets.length === 0 ? (
          <div className="empty-state">Aucun cabinet.</div>
        ) : (
          <div className="tableau-adaptable">
            <table className="table-empilable table-empilable-en-carte">
              <thead>
                <tr>
                  <th className="hide-mobile"></th>
                  <th>Cabinet</th>
                  <th>Dossiers</th>
                  <th className="hide-mobile">Admins</th>
                  <th className="hide-mobile">Clients</th>
                  <th className="hide-mobile">Tokens agent (E/S)</th>
                  <th className="hide-mobile">Coût estimé agent</th>
                  <th className="hide-mobile">Plafond IA (mois)</th>
                  <th className="hide-mobile">Créé le</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {cabinets.map((c) => (
                  <tr key={c.id}>
                    <td className="hide-mobile" data-libelle="Couleur">
                      <span
                        title={c.couleur_primaire ?? 'Aucune couleur configurée'}
                        style={{
                          display: 'inline-block', width: 14, height: 14, borderRadius: '50%',
                          background: c.couleur_primaire ?? 'var(--color-border)',
                          border: '1px solid var(--color-border)',
                        }}
                      />
                    </td>
                    <td data-libelle="Cabinet" style={{ fontWeight: 600 }}>{c.nom}</td>
                    <td data-libelle="Dossiers">{c.nb_dossiers}</td>
                    <td className="hide-mobile" data-libelle="Admins">{c.nb_admins}</td>
                    <td className="hide-mobile" data-libelle="Clients">{c.nb_clients}</td>
                    <td className="hide-mobile" data-libelle="Tokens agent (E/S)">
                      {c.tokens_entree === 0 && c.tokens_sortie === 0
                        ? <span className="muted">—</span>
                        : `${c.tokens_entree.toLocaleString('fr-FR')} / ${c.tokens_sortie.toLocaleString('fr-FR')}`}
                    </td>
                    <td className="hide-mobile" data-libelle="Coût estimé agent">{formatUsd(estimerCoutUsd(c.tokens_entree, c.tokens_sortie))}</td>
                    <td className="hide-mobile" data-libelle="Plafond IA (mois)">
                      {!c.plafonds_lus ? (
                        <span className="muted">Illisibles</span>
                      ) : c.limite_ia_alerte_usd == null && c.limite_ia_blocage_usd == null ? (
                        <span className="muted">Aucun</span>
                      ) : (
                        // Une `div` : repliée, la cellule est une rangée flex, et la pastille et ses seuils y seraient deux pièces à part.
                        <div>
                          <span
                            className={`badge ${
                              c.limite_ia_blocage_usd != null && c.cout_mois_usd >= c.limite_ia_blocage_usd ? 'badge-danger'
                              : c.limite_ia_alerte_usd != null && c.cout_mois_usd >= c.limite_ia_alerte_usd ? 'badge-warning'
                              : 'badge-ok'
                            }`}
                          >
                            {formatUsd(c.cout_mois_usd)}
                          </span>
                          <div className="muted" style={{ fontSize: '0.78rem' }}>
                            alerte {c.limite_ia_alerte_usd != null ? formatUsd(c.limite_ia_alerte_usd) : '—'} · blocage {c.limite_ia_blocage_usd != null ? formatUsd(c.limite_ia_blocage_usd) : '—'}
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="hide-mobile" data-libelle="Créé le">{formatDate(c.created_at)}</td>
                    <td className="td-actions">
                      {c.plafonds_lus && (
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => ouvrirPlafond(c)}>
                          Plafond IA
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={c.nb_dossiers === 0 || exportEnCours !== null}
                        title={c.nb_dossiers === 0 ? 'Aucun dossier à exporter.' : undefined}
                        onClick={() => exporterCabinet(c)}
                      >
                        {exportEnCours === c.id
                          ? (exportProgression ? `Export… (${exportProgression.fait}/${exportProgression.total})` : 'Export…')
                          : 'Exporter'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={c.nb_dossiers > 0 || c.nb_admins > 0}
                        title={c.nb_dossiers > 0 || c.nb_admins > 0
                          ? `Retirez d'abord ses ${accorder(c.nb_dossiers, 'dossier')} et ${accorder(c.nb_admins, 'membre')} d'équipe.`
                          : undefined}
                        onClick={() => setASupprimer(c)}
                      >
                        Supprimer
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Les modules de chaque cabinet (conception 56, OPT4) : rien ne lit `options_des_cabinets` avant sa migration. */}
      {OPTIONS_DES_CABINETS_PREVUES && <OptionsDesCabinets relecture={relectureDesOptions} />}

      {/* La restauration vit ici parce qu'on restaure un dossier qui n'existe PLUS : il n'y a aucun
          écran de dossier où mettre ce bouton. Et parce que c'est la seule action de l'application
          qui écrive des milliers de lignes d'un coup, dans une base dont on n'a pas forcément
          vérifié que c'est la bonne. */}
      <RestaurationCard />

      {ajout && (
        <div style={overlayStyle}>
          <CarteDeFenetre fermeture={{ fermer: fermerLaCreation, enCours: enregistrement, saisieModifiee: nom !== '' || email !== '' || password !== '' ? 'le cabinet en cours de saisie' : null }} className="card" role="dialog" aria-modal="true" aria-labelledby="fenetre-nouveau-cabinet" style={{ width: 'min(420px, 92vw)' }}>
            <h2 id="fenetre-nouveau-cabinet" style={{ marginTop: 0 }}>Nouveau cabinet</h2>
            <p className="muted" style={{ marginTop: -8 }}>
              Créez le cabinet et son premier comptable en chef — il pourra ensuite inviter le reste de
              son équipe lui-même depuis son propre écran Équipe.
            </p>
            <form onSubmit={creerCabinet}>
              <div className="field">
                <label htmlFor="cab-nom">Nom du cabinet</label>
                <input id="cab-nom" required value={nom} onChange={(e) => setNom(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="cab-email">Email du comptable en chef</label>
                <input id="cab-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="cab-password">Mot de passe</label>
                {/* En clair : le super-administrateur le communique. `new-password` dit au navigateur qu'il s'agit d'un mot de
                    passe neuf : il n'y propose aucun de ceux qu'il a enregistrés. */}
                <input
                  id="cab-password" type="text" required minLength={LONGUEUR_MINIMALE_MOT_DE_PASSE} autoComplete="new-password"
                  aria-describedby="cab-password-regle cab-password-consigne" value={password} onChange={(e) => setPassword(e.target.value)}
                />
                <span className="muted" id="cab-password-regle">{REGLE_DU_MOT_DE_PASSE}</span>
                {/* CABNEUF-Q2 (A) : la consigne qui accompagne le mot de passe remis. */}
                <span className="muted" id="cab-password-consigne">{CONSIGNE_DU_PREMIER_MOT_DE_PASSE}</span>
              </div>
              {erreur && <p className="error-text">{erreur}</p>}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
                <button type="button" className="btn btn-outline" onClick={fermerLaCreation} disabled={enregistrement}>Annuler</button>
                <button type="submit" className="btn btn-primary" disabled={enregistrement}>
                  {enregistrement ? 'Création…' : 'Créer le cabinet'}
                </button>
              </div>
            </form>
          </CarteDeFenetre>
        </div>
      )}

      {plafondEdit && (
        <div style={overlayStyle}>
          <CarteDeFenetre fermeture={{ fermer: () => setPlafondEdit(null), enCours: plafondEnregistrement, saisieModifiee: saisieDiffere([plafondAlerte, plafondBlocage], [plafondEdit.limite_ia_alerte_usd != null ? String(plafondEdit.limite_ia_alerte_usd) : '', plafondEdit.limite_ia_blocage_usd != null ? String(plafondEdit.limite_ia_blocage_usd) : '']) ? 'les plafonds en cours de saisie' : null }} className="card" role="dialog" aria-modal="true" aria-labelledby="fenetre-plafond-ia" style={{ width: 'min(420px, 92vw)' }}>
            <h2 id="fenetre-plafond-ia" style={{ marginTop: 0 }}>Plafond IA — {plafondEdit.nom}</h2>
            <p className="muted" style={{ marginTop: -8 }}>
              Calculé sur l'usage de l'agent comptable (Claude, tous les dossiers du cabinet confondus)
              depuis le début du mois calendaire en cours. L'alerte signale sans bloquer ; le blocage
              refuse toute nouvelle question de l'agent jusqu'au mois prochain. Laissez un champ vide
              pour ne fixer aucun plafond sur ce seuil.
            </p>
            <form onSubmit={enregistrerPlafond}>
              <div className="field">
                <label htmlFor="plafond-alerte">Seuil d'alerte (USD)</label>
                <input id="plafond-alerte" type="number" min="0" step="0.01" placeholder="Aucun" value={plafondAlerte} onChange={(e) => setPlafondAlerte(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="plafond-blocage">Seuil de blocage (USD)</label>
                <input id="plafond-blocage" type="number" min="0" step="0.01" placeholder="Aucun" value={plafondBlocage} onChange={(e) => setPlafondBlocage(e.target.value)} />
              </div>
              {plafondErreur && <p className="error-text">{plafondErreur}</p>}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
                <button type="button" className="btn btn-outline" onClick={() => setPlafondEdit(null)} disabled={plafondEnregistrement}>Annuler</button>
                <button type="submit" className="btn btn-primary" disabled={plafondEnregistrement}>
                  {plafondEnregistrement ? 'Enregistrement…' : 'Enregistrer'}
                </button>
              </div>
            </form>
          </CarteDeFenetre>
        </div>
      )}

      {aSupprimer && chefAConfirmer !== null && (
        <ConfirmationSuppression
          key={`chef-${chefAConfirmer}`}
          titre="Supprimer ce cabinet et son comptable en chef"
          description={descriptionDeLaSuppressionAvecSonChef(aSupprimer.nom, chefAConfirmer)}
          nomAttendu={chefAConfirmer}
          boutonLabel="Supprimer le cabinet et son chef"
          enCours={suppressionEnCours}
          erreur={suppressionErreur}
          onConfirmer={supprimerCabinet}
          onAnnuler={() => { setASupprimer(null); setChefAConfirmer(null); setSuppressionErreur(null) }}
        />
      )}
      {aSupprimer && chefAConfirmer === null && (
        <ConfirmationSuppression
          titre="Supprimer ce cabinet"
          description={`Cette action supprime définitivement le cabinet « ${aSupprimer.nom} ». Impossible tant qu'il a encore des dossiers ou des membres d'équipe (retirez-les d'abord) ; sans dossier, et son comptable en chef seul dans l'équipe, son adresse vous est demandée ensuite : il part avec le cabinet.\n\nPartent avec lui, sans retour : sa charte et son logo, ses modules ouverts et les plafonds de son assistant, son modèle de plan comptable, le journal de consommation de son assistant et les attestations des copies de ses fichiers.`}
          nomAttendu={aSupprimer.nom}
          boutonLabel="Supprimer définitivement"
          enCours={suppressionEnCours}
          erreur={suppressionErreur}
          onConfirmer={supprimerCabinet}
          onAnnuler={() => { setASupprimer(null); setChefAConfirmer(null); setSuppressionErreur(null) }}
        />
      )}
    </>
  )
}

const overlayStyle: CSSProperties = {
  position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50, padding: 20,
}
