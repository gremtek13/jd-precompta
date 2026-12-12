import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { scinderLeMotif } from '../lib/motifAuClient'
import { aujourdHuiAParis, formatDate } from '../lib/format'
import { telechargerUnPdf } from '../lib/apercu'
import { COUPURE_D_UNE_LECTURE, MORCEAU_NON_CHARGE, estUneCoupureDuReseau } from '../lib/coupureDuReseau'
import { estUnMorceauPerime } from '../lib/morceauPerime'
import { pdfDeLaLettre } from '../lib/pdfLettreDeMission'
import { LIBELLE_MISSION, libelleDesHonorairesALEcran } from '../lib/lettresDeMissionVue'
import {
  COMMENT_ACCEPTER, etatEnMots, etatPourLeClient, pdfDeLaLettreDuClient, quiSigne, type LettreDuClient,
} from '../lib/lettresDuClient'
import { lireLesLettresDuClient, type LettresDuClientLues } from '../lib/lettresDuClientLecture'

// « MES LETTRES DE MISSION » (espace client, ligne 47, étape LM6 ; la base : `lettres_du_client`). L'écran du client qui
// porte la case « Documents » sur la société AFFICHÉE : les lettres de mission que son cabinet lui a PROPOSÉES, telles
// qu'elles se sont figées — missions, tâches, honoraires, durée —, leur état, et leur PDF, tiré des seules valeurs figées
// par la mise en page du cabinet et refusé d'une lettre dont la base n'a pas retrouvé l'empreinte.
//
// AUCUN GESTE N'ÉCRIT : l'acceptation en ligne reste fermée (LM-Q10) ; l'écran dit comment accepter hors ligne. RIEN N'EST
// AFFIRMÉ SUR UNE LECTURE ABSENTE, EN COURS, REFUSÉE OU ILLISIBLE : « Chargement… » avant le retour ; « aucune lettre » ne se
// dit que d'une valeur lue entière. Le téléchargement passe un verrou `useRef` (rien ne s'écrit, mais deux clics ne tirent
// pas deux PDF).

export default function ClientLettresDeMission() {
  const { dossierActifId } = useAuth()
  const dossierId = dossierActifId
  const [lecture, setLecture] = useState<LettresDuClientLues | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const telechargement = useRef(false)
  const [occupe, setOccupe] = useState(false)

  useEffect(() => {
    if (!dossierId) return
    // La coque remonte l'écran à chaque changement de société (`<Outlet key>`) ; une réponse arrivée après coup ne s'écrit pas.
    let annule = false
    void lireLesLettresDuClient(dossierId).then((l) => { if (!annule) setLecture(l) })
    return () => { annule = true }
  }, [dossierId])

  const lue = lecture !== null && lecture.dossierId === dossierId ? lecture : null

  async function telecharger(l: LettreDuClient) {
    if (telechargement.current) return
    telechargement.current = true
    setOccupe(true)
    setMessage(null)
    try {
      const pdf = pdfDeLaLettreDuClient(l)
      if (!pdf.ok) { setMessage(pdf.message); return }
      const octets = await pdfDeLaLettre(pdf.blocs, { empreinte: pdf.empreinte, instant: pdf.instant })
      const issue = telechargerUnPdf(octets, pdf.nom)
      if (!issue.ok) setMessage(issue.message)
    } catch (e) {
      // Une coupure dit la phrase d'une lecture (le tirage n'écrit rien), un morceau non chargé la sienne : « réessaie » n'y suffit
      // pas quand le site a été republié (12/12/2026).
      setMessage(estUnMorceauPerime(e) ? `Le PDF n’a pas pu être tiré. ${MORCEAU_NON_CHARGE}`
        : estUneCoupureDuReseau(e) ? `Le PDF n’a pas pu être tiré : ${COUPURE_D_UNE_LECTURE}.`
          : 'Le PDF n’a pas pu être tiré : réessaie, ou demande la lettre à ton cabinet.')
    } finally {
      telechargement.current = false
      setOccupe(false)
    }
  }

  const aujourdhui = aujourdHuiAParis()
  // Les mots d'une classe qui existe : `topbar`, `muted`, `error-text`, `card` (une première version écrivait `page`, `carte`, `encart`,
  // `texte-discret` et `message-erreur`, qu'aucune règle de `index.css` ne connaît : titre géant, aucune carte, empreinte collée au titre
  // suivant — relevé au banc `client-documents` le 03/12/2026).
  return (
    <>
      <div className="topbar"><h1>Mes lettres de mission</h1></div>
      <p className="muted" style={{ marginTop: 0 }}>
        Les lettres de mission que ton cabinet t’a proposées : ce qu’il fait pour toi, ce qui reste de ton côté, ses honoraires
        et leur durée, telles qu’elles ont été figées à la proposition.
      </p>
      {message && <p className="error-text" role="alert">{message}</p>}
      {!dossierId ? null : lue === null ? (
        <p className="muted">Chargement…</p>
      ) : lue.etat === 'refusee' ? (
        <p className="error-text">Tes lettres de mission ne te sont pas ouvertes : {lue.motif}</p>
      ) : lue.etat === 'illisible' ? (
        <p className="error-text" title={scinderLeMotif(lue.motif).technique ?? undefined}>Tes lettres de mission n’ont pas pu être lues : {scinderLeMotif(lue.motif).phrase}. Rien n’est dit d’ici.</p>
      ) : lue.lettres.length === 0 ? (
        <p className="muted">Ton cabinet ne t’a proposé aucune lettre de mission.</p>
      ) : (
        [...lue.lettres].reverse().map((l) => {
          const etat = etatPourLeClient(l, lue.lettres, aujourdhui)
          return (
            <section key={l.id} className="card" style={{ marginBottom: 12 }} aria-label={`Lettre proposée le ${formatDate(l.proposee_le)}`}>
              <h2 style={{ fontSize: '1.05rem', marginTop: 0 }}>Lettre proposée le {formatDate(l.proposee_le)}</h2>
              <p><strong>{etatEnMots(l, etat)}</strong></p>
              <p>Missions : {l.missions.map((m) => LIBELLE_MISSION[m]).join(', ')}</p>
              <ul style={{ paddingLeft: 18 }}>{l.honoraires.map((h, i) => <li key={i}>{libelleDesHonorairesALEcran(h)}</li>)}</ul>
              <p>
                Effet au {formatDate(l.date_effet)}, première période jusqu’au {formatDate(l.fin_initiale)}
                {l.reconduction_tacite ? ', reconduite tacitement' : ', sans reconduction tacite'}{'\u00a0; préavis de '}{l.preavis_mois}{'\u00a0mois.'}
              </p>
              {etat === 'proposee' && (
                <>
                  <p>{COMMENT_ACCEPTER}</p>
                  <p className="muted">{quiSigne(l)}</p>
                </>
              )}
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <button type="button" className="btn btn-outline" disabled={occupe} onClick={() => void telecharger(l)}>
                  Télécharger la lettre (PDF)
                </button>
              </div>
              {/* L'empreinte ne dit rien au client dans l'affichage courant (relecture à 390 px, 04/12/2026) ; elle reste, repliée,
                  la preuve de la version reçue, que le PDF porte aussi. */}
              <details className="muted" style={{ marginTop: 8, fontSize: '0.82rem' }}>
                <summary style={{ cursor: 'pointer' }}>Détail technique</summary>
                <p style={{ margin: '6px 0 0', overflowWrap: 'anywhere' }}>
                  Empreinte de cette version de la lettre : {l.empreinte.slice(0, 12)}…
                </p>
              </details>
            </section>
          )
        })
      )}
    </>
  )
}
