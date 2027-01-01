import { useSaisieModifiee } from '../lib/clavierDesFenetres'
import { useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { MOTS_DES_REFUS_DES_FONCTIONS, extraireErreurFonction } from '../lib/invokeErreur'
import { issueDeLEnvoiInconnue } from '../lib/envoisReserves'
import { messageErreur } from '../lib/messageErreur'
import { estUneCoupureDuReseau } from '../lib/coupureDuReseau'
import { useFocusDeLaFenetre } from '../lib/focusApresGeste'
import type { EspaceVentes } from '../lib/espaceVentes'
import { AVIS_DES_ENVOIS_DU_CLIENT, refusDuMessageDuClient } from '../lib/envoiDuClient'

interface Props {
  // L'espace qui ouvre la fenêtre : le cabinet se vouvoie, le client se tutoie (NEUF-Q4 (A)) — la relance d'une facture en
  // retard sert les deux espaces, les autres envois le cabinet seul. Sans défaut : une fenêtre ouverte par le client qui
  // parlerait comme au cabinet, ou l'inverse, ne compilerait pas.
  espace: EspaceVentes
  dossierId: string
  // « relance_facture » : la relance d'une facture en retard (étape C5), offerte par l'onglet des factures sous
  // `RELANCES_EXPORTEES` (levé le 08/11/2026, `send-email` v11 en production).
  type: 'facture' | 'relance_pieces' | 'relance_facture'
  // Adresse déjà connue (memberships.email pour une relance, factures_emises.tiers_email pour un
  // renvoi) — pré-remplie mais toujours modifiable, un cabinet peut vouloir viser une autre adresse.
  destinataireInitial?: string | null
  factureId?: string
  titre: string
  description: string
  // Ce que l'écran montre avant le formulaire (la relance : le retard et les pénalités calculées).
  avant?: ReactNode
  onClose: () => void
  onSent?: () => void
  // L'issue inconnue (la connexion coupée, le délai passé) : l'e-mail est peut-être parti, et une relance notée au journal ;
  // l'onglet se relit, attendu avant que la fenêtre ne relâche son verrou (relecture adverse du 12/12/2026).
  onRelire?: () => void | Promise<unknown>
}

// Modale générique d'envoi d'e-mail (voir supabase/functions/send-email) — réutilisée pour les deux
// modèles existants (facture, relance de pièces) plutôt que dupliquée : seuls le titre/la description
// et les paramètres passés à la fonction changent d'un usage à l'autre.
export default function EnvoyerEmailModal({ espace, dossierId, type, destinataireInitial, factureId, titre, description, avant, onClose, onSent, onRelire }: Props) {
  const [destinataire, setDestinataire] = useState(destinataireInitial ?? '')
  const [message, setMessage] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [envoye, setEnvoye] = useState(false)

  // Verrou d'exécution en `useRef` et non en état React : `setEnvoi(true)` ne prend effet qu'au
  // rendu suivant, donc `disabled={envoi}` laisse passer deux soumissions rapprochées. Sur un
  // FORMULAIRE le déclencheur n'est même pas le double clic mais deux « Entrée », geste banal.
  //
  // C'est le porteur le plus coûteux du motif : les autres dupliquent une LIGNE, qu'on peut
  // supprimer. Celui-ci envoie deux fois le même e-mail au client — une facture ou une relance en
  // double dans sa boîte, que rien ne peut retirer. Posé AVANT le premier `await`, et avant tout
  // `try` (voir CLAUDE.md : placé dans le `try`, le refus du deuxième clic relâcherait par son
  // `finally` le verrou du premier).
  const envoiEnCours = useRef(false)
  // MAIL-DEST-Q1 (A) : le message d'un accès client tient en 2 000 caractères, dit avant le clic, « Envoyer » grisé dessous ;
  // l'adresse connue en base, la fonction la juge (l'avis la dit).
  const refusDuMessage = espace === 'client' ? refusDuMessageDuClient(message) : null
  const messageAChange = useSaisieModifiee({ destinataire, message }, true)
  // Le focus, Tab et Échap de la fenêtre (FEN-Q1 : lib/focusApresGeste.ts, lib/clavierDesFenetres.ts).
  const fenetre = useFocusDeLaFenetre<HTMLDivElement>({
    fermer: onClose,
    enCours: envoi,
    saisieModifiee: messageAChange && !envoye ? 'le message en cours de saisie' : null,
  })

  async function envoyer(e: FormEvent) {
    e.preventDefault()
    if (envoiEnCours.current || refusDuMessage !== null) return
    envoiEnCours.current = true
    setEnvoi(true)
    setErreur(null)
    // LE RELÂCHEMENT VIT DANS UN `finally` — seconde moitié de la règle du verrou, et elle manquait
    // ici jusqu'au 21/09/2026 : les deux affectations suivaient l'`await` en clair, donc une
    // exception inattendue laissait le verrou PRIS et `envoi` à true. L'écran se figeait alors sans
    // rien dire — bouton grisé, aucun message, aucun moyen de réessayer sans rouvrir la modale — sur
    // l'action qui SORT de l'application. Trouvé par balayage après le même défaut dans
    // `SuperPdpFactureModal`, et c'est `verrousExecution.test.ts` qui l'interdit désormais partout.
    try {
      const { data, error: invokeError } = await supabase.functions.invoke<{ ok?: boolean; error?: string }>('send-email', {
        body: { dossierId, type, destinataire: destinataire.trim(), message: message.trim() || undefined, factureId },
      })
      if (data?.error || invokeError) {
        const phrase = data?.error ?? await extraireErreurFonction(invokeError, "Échec de l'envoi.")
        setErreur(phrase)
        // Un envoi dont l'issue n'est pas connue — la connexion coupée, le délai dépassé, ou l'issue inconnue que send-email note au
        // journal (502, envoyer-email#2) — a pu partir : l'onglet se relit, et la relance notée « issue inconnue » se dit.
        if (invokeError ? await issueDeLEnvoiInconnue(invokeError)
          : phrase === MOTS_DES_REFUS_DES_FONCTIONS.reseau || phrase === MOTS_DES_REFUS_DES_FONCTIONS.delai) await onRelire?.()
        return
      }
      setEnvoye(true)
      onSent?.()
    } catch (err) {
      setErreur(messageErreur(err, "Échec de l'envoi."))
      if (estUneCoupureDuReseau(err)) await onRelire?.()
    } finally {
      setEnvoi(false)
      envoiEnCours.current = false
    }
  }

  return (
    <div style={overlayStyle}>
      <div ref={fenetre} className="card" role="dialog" aria-modal="true" aria-labelledby="fenetre-vente-courriel" style={{ width: 'min(480px, 92vw)' }}>
        <h2 id="fenetre-vente-courriel" style={{ marginTop: 0 }}>{titre}</h2>
        {envoye ? (
          <>
            <p><span className="badge badge-ok">Envoyé</span> à {destinataire}.</p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
              <button type="button" className="btn btn-primary" onClick={onClose}>Fermer</button>
            </div>
          </>
        ) : (
          <form onSubmit={envoyer}>
            <p className="muted" style={{ marginTop: -8 }}>{description}</p>
            {avant}
            <div className="field">
              <label htmlFor="email-destinataire">Adresse du destinataire</label>
              <input id="email-destinataire" type="email" required value={destinataire} onChange={(e) => setDestinataire(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="email-message">Message personnalisé (facultatif)</label>
              <textarea id="email-message" rows={3} value={message} onChange={(e) => setMessage(e.target.value)} placeholder={espace === 'client' ? 'Laisse vide pour le message par défaut.' : 'Laissez vide pour le message par défaut.'} />
            </div>
            {espace === 'client' && <p className="muted">{AVIS_DES_ENVOIS_DU_CLIENT}</p>}
            {refusDuMessage && <p className="error-text">{refusDuMessage}</p>}
            {erreur && <p className="error-text">{erreur}</p>}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
              <button type="button" className="btn btn-outline" onClick={onClose} disabled={envoi}>Annuler</button>
              <button type="submit" className="btn btn-primary" disabled={envoi || refusDuMessage !== null}>{envoi ? 'Envoi…' : 'Envoyer'}</button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

const overlayStyle: CSSProperties = {
  position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50, padding: 20,
}
