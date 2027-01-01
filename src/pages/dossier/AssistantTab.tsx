import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { formatDate } from '../../lib/format'
import { formatUsd } from '../../lib/coutsApi'
import { AVERTISSEMENT_CONSOMMATION_NON_NOTEE, CONSOMMATION_TENUE_PAR_LA_FONCTION } from '../../lib/consommationDeLAssistant'
import {
  FERMETURE_RETENUE_PENDANT_LA_REPONSE, MOTS_DES_ERREURS_DE_L_ASSISTANT, historiqueEnvoye, messageDErreurDeLAssistant, refusDeLaQuestion,
} from '../../lib/assistantDuNavigateur'
import { lireTout } from '../../lib/lectureComplete'
import { COUPURE_AVANT_LA_REPONSE, estUneCoupureDuReseau } from '../../lib/coupureDuReseau'
import { messageErreur } from '../../lib/messageErreur'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'
import { EntetePanneau } from '../../components/PanneauDroit'
import { IconAssistant, IconEnvoyer } from '../../components/icons'
import { AUCUNE_LIGNE_RETIREE } from '../../lib/versionLue'
import { useGardePanneau } from '../../lib/panneauDroit'

interface MessageBrut {
  conversation_id: string
  role: 'user' | 'assistant'
  texte: string
  outils_utilises: string[] | null
  created_at: string
}

// Assistant conversationnel en lecture seule sur ce dossier (voir supabase/functions/agent-comptable) :
// répond à des questions ("Pourquoi le compte 6251 a augmenté ?", "Quelles sont les anomalies ?") en
// interrogeant les données déjà en base via des outils contrôlés, jamais en écrivant quoi que ce soit.
// Historique persisté dans agent_conversations, partagé entre tous les admins du cabinet pour ce
// dossier (comme le reste de l'appli — le cabinet est un seul acteur) : changer d'onglet ou recharger
// la page ne perd plus la conversation.
//
// Plusieurs conversations distinctes par dossier (voir conversation_id, migration
// agent_conversations_threads) — "Nouvelle conversation" ouvrait auparavant un fil vide en effaçant
// définitivement l'ancien, partagé avec tout le cabinet, sans confirmation (voir audit ergonomie).
// Elle se contente maintenant de générer un nouvel identifiant de fil localement : rien n'est
// supprimé, les anciennes conversations restent consultables depuis le menu "Conversations". Seule
// une suppression explicite (bouton "×" sur un fil précis, avec confirmation) efface pour de bon.
//
// Il vit dans le panneau de droite (voir AssistantDossier) et y porte son propre en-tête, parce que le
// menu des conversations y a sa place à côté du bouton de fermeture. UNE instance par dossier : son
// parent la monte avec `key={dossierId}` — voir AssistantDossier pour ce que ça empêche.
export default function AssistantTab({ dossierId, dossierNom, onFermer, nomDuVolet }: {
  dossierId: string
  dossierNom: string | null
  onFermer: () => void
  /** Le nom du contenu que l'assistant occupe dans le panneau de droite : sa garde de sortie s'y pose (ASSIST4-Q1). */
  nomDuVolet: string
}) {
  const { session } = useAuth()
  const [tous, setTous] = useState<MessageBrut[]>([])
  const [lectureIncomplete, setLectureIncomplete] = useState<string | null>(null)
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [chargement, setChargement] = useState(true)
  // Les fils que la lecture a rendus quand elle s'est arrêtée en route (nul : lue en entier). Lue dans l'ordre des dates, elle
  // garde les PREMIERS messages : un fil lu peut avoir perdu ses derniers tours, ceux-là mêmes que la fonction relit. Une question
  // n'y part pas — elle répondrait sur un fil amputé de sa fin — ; un fil neuf n'a rien à perdre (relecture adverse du 12/12/2026).
  const [filsLusEnPartie, setFilsLusEnPartie] = useState<ReadonlySet<string> | null>(null)
  const [input, setInput] = useState('')
  // Le fil de la question qui attend sa réponse (nul : aucune). Le cabinet peut lire un autre fil pendant les deux minutes qu'elle
  // peut attendre : « réfléchit », le refus et la consommation non notée se disent sous le fil de la question, jamais sous celui
  // qu'il lit (relecture adverse du 12/12/2026).
  const [filEnAttente, setFilEnAttente] = useState<string | null>(null)
  const loading = filEnAttente !== null
  // ASSIST4-Q1 (A) : tant qu'une réponse est en cours, la garde du panneau retient sa fermeture (et un autre contenu qui prendrait
  // sa place), et le dit ; relâchée à la réponse.
  const [fermetureRetenue, setFermetureRetenue] = useState(false)
  const retenirLaFermeture = useCallback(() => { setFermetureRetenue(true); return false }, [])
  useGardePanneau(nomDuVolet, loading ? retenirLaFermeture : null)
  if (!loading && fermetureRetenue) setFermetureRetenue(false)
  const [error, setError] = useState<{ fil: string; texte: string } | null>(null)
  // Plafond IA du cabinet (voir agent-comptable, verifierPlafondCabinet et migration
  // cabinets_plafond_ia) : non bloquant, contrairement au blocage (qui remonte comme une erreur
  // ordinaire via data.error, voir plus bas) — juste un signal affiché au comptable après chaque
  // réponse. Propre à cette instance, donc au dossier consulté (voir la clé posée par le parent).
  const [alerteCout, setAlerteCout] = useState<{ coutMoisUsd: number; limiteAlerteUsd: number } | null>(null)
  // La fonction n'a pas pu noter la consommation de la réponse qu'elle rend (ASSIST-Q1, `consommation_non_notee`) : le plafond du
  // cabinet ne la compte pas, et l'écran le dit, sous la réponse.
  const [consommationNonNotee, setConsommationNonNotee] = useState<string | null>(null)
  const [historiqueOuvert, setHistoriqueOuvert] = useState(false)
  // Verrou d'exécution de l'envoi, en `useRef` : `loading`, lu dans la fermeture du rendu, valait `false` pour deux
  // « Entrée » du même rendu, et la question partait deux fois — deux appels FACTURÉS au modèle, deux réponses comptées
  // dans le plafond du cabinet. Relâché à la réponse : le fil montre ce qu'elle a rendu, il ne relit rien.
  const envoiEnCours = useRef(false)
  // Le fil de la question en cours, pour le retrait : supprimé pendant l'attente, il renaissait de la réponse, écrite après
  // coup dans la conversation que la confirmation venait de dire partie pour tout le cabinet (relecture adverse du 12/12/2026).
  const filDeLaQuestion = useRef<string | null>(null)
  // Le verrou du retrait d'une conversation (voir `supprimerConversation`).
  const retraitConversationEnCours = useRef(false)
  const zoneRef = useRef<HTMLTextAreaElement>(null)
  // Le focus rendu au champ après la réponse. `focus()` dans le `finally` visait un champ encore DÉSACTIVÉ (`disabled={loading}`,
  // relâché au rendu suivant) : le navigateur l'ignorait, et le cabinet devait recliquer dans le champ à chaque question. Rendu
  // après le rendu qui le réactive, et seulement si le focus n'est pas parti ailleurs entre-temps (relecture du 12/12/2026).
  const [focusDemande, setFocusDemande] = useState(0)
  const racineRef = useRef<HTMLDivElement>(null)
  const historiqueRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (loading || focusDemande === 0) return
    const actif = document.activeElement
    if (!actif || actif === document.body || racineRef.current?.contains(actif)) zoneRef.current?.focus()
  }, [loading, focusDemande])

  useEffect(() => {
    function surClicExterieur(e: MouseEvent) {
      if (historiqueRef.current && !historiqueRef.current.contains(e.target as Node)) setHistoriqueOuvert(false)
    }
    document.addEventListener('mousedown', surClicExterieur)
    return () => document.removeEventListener('mousedown', surClicExterieur)
  }, [])

  useEffect(() => {
    async function charger() {
      // Une ligne par message : c'est la table qui grandit le plus vite du projet. Tronquée, le fil
      // repris perd ses premiers échanges — donc le contexte même que l'assistant relit.
      // Tri TOTAL : `created_at` n'est pas unique, deux messages peuvent partager la milliseconde.
      const lecture = await lireTout<MessageBrut>((debut, fin) =>
        supabase.from('agent_conversations').select('conversation_id, role, texte, outils_utilises, created_at, id', { count: 'exact' })
          .eq('dossier_id', dossierId).order('created_at', { ascending: true }).order('id').range(debut, fin),
      )
      // L'onglet se remonte d'un dossier à l'autre ; le drapeau couvre le démontage pendant la lecture (audit du 28/11/2026).
      if (annule) return
      const lignes = lecture.lignes
      setLectureIncomplete(lecture.complete ? null : lecture.motif)
      setFilsLusEnPartie(lecture.complete ? null : new Set(lignes.map((l) => l.conversation_id)))
      setTous(lignes)
      // Ouvre le fil le plus récent s'il y en a un, sinon un fil neuf — sauf si l'opérateur en a déjà
      // choisi ou commencé un pendant la lecture : elle ne doit pas le lui retirer sous les yeux. Lue en partie, la liste ne
      // dit pas quel fil est le plus récent : un fil neuf.
      setConversationId((actuel) => actuel ?? (lecture.complete && lignes.length > 0 ? lignes[lignes.length - 1].conversation_id : crypto.randomUUID()))
      setChargement(false)
    }
    let annule = false
    charger()
    return () => { annule = true }
  }, [dossierId])

  // Un fil par conversation_id, le plus récent en premier — regroupé côté client à partir de la même
  // liste déjà chargée (pas de requête séparée) : le volume par dossier reste modeste, comme pour les
  // lignes bancaires ou les pièces ailleurs dans l'appli.
  const threads = useMemo(() => {
    const parConversation = new Map<string, MessageBrut[]>()
    for (const m of tous) {
      const arr = parConversation.get(m.conversation_id) ?? []
      arr.push(m)
      parConversation.set(m.conversation_id, arr)
    }
    return [...parConversation.entries()]
      .map(([id, msgs]) => ({
        id,
        debut: msgs[0].created_at,
        nbMessages: msgs.length,
        premierMessage: msgs.find((m) => m.role === 'user')?.texte ?? msgs[0].texte,
      }))
      .sort((a, b) => new Date(b.debut).getTime() - new Date(a.debut).getTime())
  }, [tous])

  const messages = tous.filter((m) => m.conversation_id === conversationId)
  const refusQuestion = refusDeLaQuestion(input)
  const filRetenu = conversationId !== null && filsLusEnPartie !== null && filsLusEnPartie.has(conversationId)

  // Best-effort : un échec d'enregistrement de l'historique ne doit jamais casser la conversation
  // elle-même, seulement priver cette ligne de persistance (rare, et sans conséquence grave).
  // `usage` (tokens Bedrock consommés pour produire cette réponse — voir agent-comptable) n'existe
  // que pour un message assistant, jamais un message user (aucun appel modèle) : sert à estimer le
  // coût réel de l'agent par dossier/cabinet (voir lib/coutsApi.ts, page Comptes master). Le jour où
  // la fonction tient elle-même ce qu'elle consomme (ASSIST-Q1, `CONSOMMATION_TENUE_PAR_LA_FONCTION`,
  // lib/consommationDeLAssistant.ts), l'écran ne passe plus d'usage : les deux colonnes restent nulles,
  // celles d'avant gardent l'historique, et le plafond ne lit plus que le journal de la fonction.
  async function enregistrer(role: 'user' | 'assistant', texte: string, outils?: string[], usage?: { tokens_entree: number; tokens_sortie: number }) {
    if (!conversationId) return
    const { error } = await supabase.from('agent_conversations').insert({
      dossier_id: dossierId,
      conversation_id: conversationId,
      role,
      texte,
      outils_utilises: outils ?? null,
      tokens_entree: usage?.tokens_entree ?? null,
      tokens_sortie: usage?.tokens_sortie ?? null,
      created_by: session?.user.id ?? null,
    })
    // Reste best-effort (la conversation à l'écran n'est pas remise en cause), mais plus muet : tant que la
    // fonction ne tient pas sa consommation, cette table alimente aussi le plafond IA mensuel du cabinet,
    // que l'Edge Function recalcule en sommant tokens_entree/tokens_sortie. Une ligne perdue, c'est un coût
    // qui n'est jamais décompté.
    if (error) console.warn("Historique de l'agent non enregistré (conversation intacte) :", error.message)
  }

  async function envoyer(e: FormEvent) {
    e.preventDefault()
    const texte = input.trim()
    // Une question que la fonction couperait ne part pas : la réponse porterait sur son seul début (lib/assistantDuNavigateur.ts).
    // Ni avant le retour de l'historique (assistant-ecran#1) : la règle du bouton, que la touche Entrée contournait — la question
    // partait, facturée et écrite, puis la lecture revenue l'effaçait de l'écran, sa réponse avec elle.
    if (!texte || !conversationId || chargement || filRetenu || refusDeLaQuestion(texte) !== null) return
    // Posé avant le `try` : dedans, le `return` du deuxième envoi sortirait par le `finally` et relâcherait le verrou du
    // premier, encore en cours.
    if (envoiEnCours.current) return
    envoiEnCours.current = true
    filDeLaQuestion.current = conversationId
    setFilEnAttente(conversationId)

    try {
      setInput('')
      setError(null)
      setConsommationNonNotee(null)
      // Le fil tel que la fonction le lit — ses vingt derniers tours, chacun borné —, jamais le fil entier pour qu'elle le jette.
      const historique = historiqueEnvoye(messages)
      setTous((prev) => [...prev, { conversation_id: conversationId, role: 'user', texte, outils_utilises: null, created_at: new Date().toISOString() }])
      enregistrer('user', texte)

      const { data, error: invokeError } = await supabase.functions.invoke<{
        reponse?: string; outils_utilises?: string[]; usage?: { tokens_entree: number; tokens_sortie: number }
        alerte_cout?: boolean; cout_mois_usd?: number; limite_alerte_usd?: number; consommation_non_notee?: boolean; error?: string
      }>('agent-comptable', { body: { dossierId, message: texte, historique } })
      // Sur un statut non-2xx, data reste toujours vide (voir lib/invokeErreur.ts) — le message
      // précis se lit sur invokeError.context. C'est ici (et seulement ici) que remonte le blocage
      // par plafond IA (voir agent-comptable, verifierPlafondCabinet) : pas de champ dédié côté
      // réponse, juste ce même message d'erreur.
      if (data?.error) throw new Error(data.error)
      // La phrase de la fonction, sinon une phrase par statut — jamais l'anglais du client Supabase (lib/assistantDuNavigateur.ts).
      if (invokeError) throw new Error(await messageDErreurDeLAssistant(invokeError))
      // Un texte, et non vide : un corps d'une autre forme ferait tomber le volet au rendu (un objet n'est pas un enfant React).
      const reponseBrute: unknown = data?.reponse
      const reponseTexte = typeof reponseBrute === 'string' && reponseBrute.trim() !== '' ? reponseBrute : null
      if (reponseTexte === null) throw new Error(MOTS_DES_ERREURS_DE_L_ASSISTANT.vide)
      const outilsBruts: unknown = data?.outils_utilises
      const outils = Array.isArray(outilsBruts) ? outilsBruts.filter((o): o is string => typeof o === 'string') : undefined

      setTous((prev) => [...prev, {
        conversation_id: conversationId, role: 'assistant', texte: reponseTexte,
        outils_utilises: outils ?? null, created_at: new Date().toISOString(),
      }])
      // Le jour où la fonction tient sa consommation, l'écran ne la recopie plus : le plafond ne lit que le journal de la fonction.
      enregistrer('assistant', reponseTexte, outils, CONSOMMATION_TENUE_PAR_LA_FONCTION ? undefined : data?.usage)
      setAlerteCout(data?.alerte_cout ? { coutMoisUsd: data.cout_mois_usd ?? 0, limiteAlerteUsd: data.limite_alerte_usd ?? 0 } : null)
      setConsommationNonNotee(data?.consommation_non_notee === true ? conversationId : null)
    } catch (err) {
      setError({ fil: conversationId, texte: messageErreur(err) })
    } finally {
      envoiEnCours.current = false
      filDeLaQuestion.current = null
      setFilEnAttente(null)
      setFocusDemande((n) => n + 1)
    }
  }

  // Ouvre un fil neuf sans rien supprimer — voir le commentaire en tête de fichier. Le premier message
  // envoyé dans ce fil est ce qui le fera apparaître dans la liste des conversations ; tant que rien
  // n'est envoyé, un fil vide n'est jamais persisté.
  function nouvelleConversation() {
    setConversationId(crypto.randomUUID())
    setHistoriqueOuvert(false)
  }

  // Seule vraie suppression restante — explicitement nommée et confirmée (voir audit ergonomie),
  // contrairement à l'ancien comportement de "Nouvelle conversation".
  async function supprimerConversation(id: string) {
    if (id === filDeLaQuestion.current) {
      window.alert('Une question de cette conversation attend encore sa réponse : supprimez la conversation une fois la réponse revenue.')
      return
    }
    if (!window.confirm(
      "Supprimer définitivement cette conversation ? Elle est partagée avec le reste du cabinet — personne ne pourra plus la relire.",
    )) return
    // L'écran retire la conversation de son état local, sans rechargement : un échec silencieux la
    // ferait disparaître de l'affichage alors qu'elle reste lisible en base par tout le cabinet —
    // exactement le contraire de ce que la confirmation vient de promettre.
    // Plusieurs lignes (les messages de la conversation) : leur compte, et aucune retirée veut dire rien n'est parti — déjà
    // retirée, ou refusée.
    // Sous son verrou (relecture du 12/12/2026) : le second envoi du même rendu, ne trouvant plus aucune ligne, faisait dire
    // « n'a pas pu être supprimée » d'une conversation bien partie. Le sien, pas celui de l'envoi : une question peut attendre
    // sa réponse deux minutes, et le retrait d'un autre fil, confirmé, n'a pas à se perdre sans un mot pendant ce temps.
    if (retraitConversationEnCours.current) return
    retraitConversationEnCours.current = true
    try {
      const { count: retires, error: erreurRetrait } = await supabase.from('agent_conversations').delete({ count: 'exact' }).eq('dossier_id', dossierId).eq('conversation_id', id)
      const error = erreurRetrait ?? ((retires ?? 0) > 0 ? null : AUCUNE_LIGNE_RETIREE)
      if (error) {
        // Une coupure : l'issue est inconnue, « toujours lisible » serait peut-être faux (12/12/2026).
        window.alert(estUneCoupureDuReseau(error)
          ? COUPURE_AVANT_LA_REPONSE
          : `Cette conversation n'a pas pu être supprimée : ${messageErreur(error, 'refus de la base')}\n\nElle est toujours lisible par le cabinet.`)
        return
      }
      setTous((prev) => prev.filter((m) => m.conversation_id !== id))
      if (id === conversationId) setConversationId(crypto.randomUUID())
    } finally {
      retraitConversationEnCours.current = false
    }
  }

  function surTouche(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      envoyer(e)
    }
  }

  const menuConversations = (
    <div className="assistant-conversations" ref={historiqueRef}>
      <button
        type="button"
        className="btn btn-outline btn-sm"
        onClick={() => setHistoriqueOuvert((v) => !v)}
        aria-expanded={historiqueOuvert}
      >
        Conversations{threads.length > 0 ? ` (${threads.length})` : ''}
      </button>
      {historiqueOuvert && (
        <div className="options-menu" style={{ right: 0, left: 'auto', minWidth: 260 }}>
          <button type="button" className="nav-menu-item" onClick={nouvelleConversation}>
            + Nouvelle conversation
          </button>
          {threads.length > 0 && <div style={{ borderTop: '1px solid var(--color-border)', margin: '4px 0' }} />}
          {threads.map((t) => (
            <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              <button
                type="button"
                className={`nav-menu-item ${t.id === conversationId ? 'active' : ''}`}
                style={{ flex: 1, minWidth: 0 }}
                onClick={() => { setConversationId(t.id); setHistoriqueOuvert(false) }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'block' }}>
                  {formatDate(t.debut)} — {t.premierMessage.length > 32 ? `${t.premierMessage.slice(0, 32)}…` : t.premierMessage}
                </span>
              </button>
              <button
                type="button"
                onClick={() => supprimerConversation(t.id)}
                title="Supprimer cette conversation"
                aria-label="Supprimer cette conversation"
                style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-light)', padding: '6px 8px', fontWeight: 700 }}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )

  // Mise en page de discussion à hauteur pleine : seule la zone des messages défile, le champ de
  // saisie reste toujours visible en bas — jamais toute la conversation qui défile en bloc, ce qui
  // pousserait le champ hors de l'écran sur mobile (bug initial : le contenu débordait du panneau).
  return (
    <div className="assistant" ref={racineRef}>
      <EntetePanneau
        icone={<IconAssistant width={17} height={17} />}
        titre="Assistant"
        sousTitre={dossierNom}
        actions={menuConversations}
        onFermer={onFermer}
      />
      <div className="assistant-bandeau">
        <BandeauLecturePartielle
          quoi="L’historique des échanges"
          accord="lu"
          motif={lectureIncomplete}
          consequence={
            'Les derniers échanges d’une conversation peuvent manquer — le contexte même que l’assistant relit : ' +
            'une question ne part que dans une nouvelle conversation.'
          }
        />
      </div>

      <div className="assistant-fil" role="log" aria-label="Conversation avec l'assistant">
        {chargement ? (
          <p className="muted">Chargement…</p>
        ) : messages.length === 0 ? (
          <p className="assistant-vide">
            Répond uniquement à partir des données déjà présentes dans ce dossier — ne modifie jamais
            rien. Posez une question, par exemple « Pourquoi le compte 6251 a-t-il augmenté cette
            année ? » ou « Quelles sont les anomalies de ce dossier ? ».
          </p>
        ) : (
          messages.map((m, i) => (
            m.role === 'user' ? (
              <div key={i} className="assistant-message-client">{m.texte}</div>
            ) : (
              <div key={i} className="assistant-message-reponse">
                <div>{m.texte}</div>
                {m.outils_utilises && m.outils_utilises.length > 0 && (
                  <span className="assistant-outils">Outils utilisés : {m.outils_utilises.join(', ')}</span>
                )}
              </div>
            )
          ))
        )}
        {filEnAttente !== null && (filEnAttente === conversationId
          ? <span className="muted">L'assistant réfléchit…</span>
          : <span className="muted">Une question d’une autre conversation attend sa réponse : une autre pourra partir ensuite.</span>)}
      </div>

      {loading && fermetureRetenue && <p className="muted assistant-note" role="status">{FERMETURE_RETENUE_PENDANT_LA_REPONSE}</p>}
      {error && error.fil === conversationId && <p className="error-text assistant-note" role="alert">{error.texte}</p>}

      {alerteCout && (
        <p className="assistant-note assistant-alerte-cout">
          Seuil d'alerte du cabinet atteint : {formatUsd(alerteCout.coutMoisUsd)} d'usage de l'agent ce mois-ci
          (seuil {formatUsd(alerteCout.limiteAlerteUsd)}). L'agent reste utilisable ; seul l’éditeur de l’application ajuste ce seuil.
        </p>
      )}

      {consommationNonNotee !== null && consommationNonNotee === conversationId && <p className="assistant-note assistant-alerte-cout">{AVERTISSEMENT_CONSOMMATION_NON_NOTEE}</p>}

      <form className="assistant-saisie" onSubmit={envoyer}>
        <div className="assistant-saisie-champ">
          <textarea
            aria-label="Question"
            ref={zoneRef}
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={surTouche}
            placeholder="Poser une question sur ce dossier…"
            aria-invalid={refusQuestion !== null}
            aria-describedby={refusQuestion !== null ? 'assistant-question-trop-longue' : undefined}
            disabled={loading}
          />
          <button className="assistant-envoyer" type="submit" disabled={loading || chargement || filRetenu || !input.trim() || refusQuestion !== null} aria-label="Envoyer" title="Envoyer">
            <IconEnvoyer width={16} height={16} strokeWidth={2.2} />
          </button>
        </div>
        {refusQuestion !== null
          ? <p className="assistant-saisie-aide error-text" id="assistant-question-trop-longue">{refusQuestion}</p>
          : filRetenu
            ? <p className="assistant-saisie-aide error-text">Cette conversation n’a peut-être pas été lue jusqu’à sa fin : posez la question dans une nouvelle conversation (menu « Conversations »).</p>
            : <p className="assistant-saisie-aide">Entrée pour envoyer · Maj+Entrée pour aller à la ligne</p>}
      </form>
    </div>
  )
}
