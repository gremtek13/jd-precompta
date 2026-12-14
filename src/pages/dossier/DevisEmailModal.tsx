import { useSaisieModifiee } from '../../lib/clavierDesFenetres'
import { useFocusDeLaFenetre } from '../../lib/focusApresGeste'
import { useState, type CSSProperties } from 'react'
import { formatDate, formatMoney } from '../../lib/format'
import { pourLEspace, type EspaceVentes } from '../../lib/espaceVentes'
import { avisDeLEnvoiDuDevis, refusDeLEnvoiDuDevis, type EtatDevis } from '../../lib/devis'
import { AVIS_DES_ENVOIS_DU_CLIENT, refusDuMessageDuClient } from '../../lib/envoiDuClient'
import type { Devis } from '../../lib/types'

// L'ENVOI D'UN DEVIS ÉMIS PAR E-MAIL (espace client, étape P6c3) : l'adresse du destinataire, préremplie avec celle que le devis
// porte (`tiers_email`) et modifiable, et un message facultatif. Elle ne fait que SAISIR : la vue (DevisVue.tsx) tient le verrou,
// la confirmation qui nomme le devis, le client, le total et l'adresse, et l'appel à `send-email` (lib/devisEnvoi.ts).
//
// LES REFUS SE DISENT AVANT LE CLIC, sur l'adresse TELLE QU'ELLE PART (`refusDeLEnvoiDuDevis`, aux mots de la fonction) : « Envoyer »
// grisé sous le refus. Un devis expiré, répondu ou facturé n'est pas refusé : la fenêtre le dit (`avisDeLEnvoiDuDevis`), et la
// confirmation le redit.

type Props = {
  espace: EspaceVentes
  dossierId: string
  // Le devis tel que la liste l'a lu, et son état déduit.
  devis: Devis
  etat: EtatDevis
  occupe: boolean
  // DEVQ-1 (B) : après un geste parti sans réponse, la phrase qui dit de relire la liste ; le bouton reste grisé. Nul sinon.
  retenue: string | null
  erreur: string | null
  onClose: () => void
  onEnvoyer: (destinataire: string, message: string) => void
}

export default function DevisEmailModal(props: Props) {
  const { espace, dossierId, devis, etat, occupe, erreur } = props
  const dire = (texte: string) => pourLEspace(espace, texte)
  const [destinataire, setDestinataire] = useState(devis.tiers_email ?? '')
  const [message, setMessage] = useState('')
  const messageAChange = useSaisieModifiee({ destinataire, message }, true)
  // Le focus, Tab et Échap de la fenêtre (FEN-Q1 : lib/focusApresGeste.ts, lib/clavierDesFenetres.ts).
  const fenetre = useFocusDeLaFenetre<HTMLDivElement>({
    fermer: props.onClose,
    enCours: occupe,
    saisieModifiee: messageAChange ? 'le message en cours de saisie' : null,
  })
  // MAIL-DEST-Q1 (A) : le message d'un accès client tient en 2 000 caractères, dit avant le clic ; la fonction juge l'adresse.
  const refus = refusDeLEnvoiDuDevis(dossierId, devis, destinataire) ?? (espace === 'client' ? refusDuMessageDuClient(message) : null)
  const avis = avisDeLEnvoiDuDevis(devis, etat)

  return (
    <div style={overlayStyle}>
      <div ref={fenetre} className="card" role="dialog" aria-modal="true" aria-labelledby="devis-email-titre" style={{ width: 'min(520px, 96vw)', maxHeight: '92vh', overflowY: 'auto' }}>
        <h2 id="devis-email-titre" style={{ marginTop: 0 }}>Envoyer le devis {devis.numero} par e-mail</h2>
        <p className="muted" style={{ marginTop: 0 }}>
          <span className="nom-fichier">{devis.tiers_nom}</span> — {formatMoney(devis.montant_ttc)} TTC, daté du {formatDate(devis.date_emission)},
          valable jusqu’au {formatDate(devis.date_validite)}. Le détail du devis (lignes, totaux, conditions, mentions légales) part dans
          le corps de l’e-mail, sans pièce jointe ; les notes et la réponse enregistrée n’y figurent pas.
        </p>

        <div className="field">
          <label htmlFor="devis-email-destinataire">Adresse du destinataire</label>
          <input
            id="devis-email-destinataire" type="email" value={destinataire}
            onChange={(e) => setDestinataire(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="devis-email-message">Message personnalisé (facultatif)</label>
          <textarea
            id="devis-email-message" rows={3} value={message} onChange={(e) => setMessage(e.target.value)}
            placeholder={espace === 'client' ? 'Laisse vide pour le message par défaut.' : 'Laissez vide pour le message par défaut.'}
          />
        </div>

        {/* MAIL-DEST-Q1 (A) : ce qu'un accès client peut envoyer, dit avant le clic. */}
        {espace === 'client' && <p className="muted">{AVIS_DES_ENVOIS_DU_CLIENT}</p>}
        {/* Le refus rendu par la base ne cache pas la raison qui grise le bouton : une saisie changée depuis se juge et se dit. */}
        {erreur && <p className="error-text" role="alert">{erreur}</p>}
        {props.retenue && <p className="alerte-tva" role="status" data-retenue="coupure">{props.retenue}</p>}
        {refus ? <p className="error-text">{dire(refus)}</p>
          : avis && <p className="alerte-tva">{dire(avis)}</p>}

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 10, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-outline" onClick={props.onClose} disabled={occupe}>Annuler</button>
          <button
            type="button" className="btn btn-primary" disabled={occupe || props.retenue != null || refus != null}
            onClick={() => props.onEnvoyer(destinataire, message)}
          >
            {occupe ? 'Envoi…' : 'Envoyer'}
          </button>
        </div>
      </div>
    </div>
  )
}

const overlayStyle: CSSProperties = {
  position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50, padding: 20,
}
