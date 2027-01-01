import { useRef, useState, type CSSProperties } from 'react'
import { echecDuGeste } from '../../lib/messageErreur'
import { useAuth } from '../../context/AuthContext'
import { typo } from '../../lib/typographie'
import {
  DEPART_DU_CLIENT_PREVU, TITRE_DE_LA_CARTE, ceQueDitLaConservation, ceQueDitLaRemise, confirmationDeLaConservation,
  confirmationDeLaLevee, dateDite, exercicesSansPaquet, refusDeLaConservation, termeAPoser,
} from '../../lib/departDuClient'
import { conserverLeDossier, leverLaConservation, type LectureDuDepart } from '../../lib/departDuClientLecture'
import { aujourdHuiAParis } from '../../lib/format'
import { useFocusApresGeste, useFocusDeLaFenetre } from '../../lib/focusApresGeste'

// LA CARTE DU DÉPART D'UN CLIENT (ligne 44, INAL5 ; INAL-Q6, « Avoir le choix »), dans l'onglet Informations, juste avant
// la zone dangereuse. Elle offre les deux voies et dit, pour chacune, ce qu'elle fait et ce qui lui manque : (1) remettre
// les archives puis supprimer — les exercices dont le paquet n'a pas été téléchargé, nommés ; (2) garder le dossier dix ans
// — le terme qu'elle prendrait, ou celui qui court, et ce qu'elle interdit. La pose et la levée passent par les fonctions de
// la base seules, au chef ; leurs refus se disent AVANT le clic (`refusDeLaConservation`, dans l'ordre de la fonction) ; la
// pose et la levée se confirment dans une fenêtre de l'application (jamais `window.confirm`, qu'on ne voit ni ne teste) qui
// NOMME le dossier, le terme et ce que la conservation retient — la suppression du dossier. Une lecture illisible n'offre aucun geste. Verrou `useRef`, relâché
// après la relecture. Rien ne s'affiche le drapeau `DEPART_DU_CLIENT_PREVU` baissé.
//
// Le focus rendu (GESTES-Q1, lib/focusApresGeste.ts) : la pose remplace son bouton par « Lever la conservation », et la levée
// l'inverse — le bouton cliqué quittait la page, et le focus retombait au document (banc des gestes, 04/12/2026). Le geste fini,
// il se rend au message qui dit son issue.

export default function DepartDuClientCard(props: {
  dossierId: string
  dossierNom: string
  lecture: LectureDuDepart | null
  /** Fait relire le départ par l'onglet, après un geste, réussi ou non. */
  onDepartEcrit: () => void
}) {
  if (!DEPART_DU_CLIENT_PREVU) return null
  return <CarteDuDepart {...props} />
}

function CarteDuDepart({ dossierId, dossierNom, lecture: lu, onDepartEcrit }: {
  dossierId: string
  dossierNom: string
  lecture: LectureDuDepart | null
  onDepartEcrit: () => void
}) {
  const { estChef } = useAuth()
  const [enCours, setEnCours] = useState(false)
  const [avis, setAvis] = useState<{ dossierId: string; erreur: string | null; fait: string | null } | null>(null)
  const gesteEnCours = useRef(false)
  // La fenêtre de confirmation ouverte, et pour quel dossier : celle d'un autre dossier ne s'affiche pas.
  const [demande, setDemande] = useState<{ dossierId: string; geste: 'poser' | 'lever' } | null>(null)
  const carte = useFocusApresGeste<HTMLDivElement>(enCours)

  // Une lecture d'un autre dossier n'est pas la sienne.
  const lecture = lu?.dossierId === dossierId ? lu : null
  const erreur = avis?.dossierId === dossierId ? avis.erreur : null
  const fait = avis?.dossierId === dossierId ? avis.fait : null
  const gesteDemande = demande?.dossierId === dossierId ? demande.geste : null

  const lue = lecture?.etat === 'lue' ? lecture : null
  const manquants = lue ? exercicesSansPaquet(lue.exercices, lue.paquets, aujourdHuiAParis()) : []
  const aPoser = lue ? termeAPoser(lue.exercices) : null
  const refusDeLaPose = lue
    ? refusDeLaConservation({ estChef, conservation: lue.conservation, exercices: lue.exercices, accesClient: lue.accesClient })
    : null

  /** Le geste est-il offert sur la lecture du moment ? La même règle ouvre la fenêtre et laisse partir l'écriture. */
  function offert(geste: 'poser' | 'lever'): boolean {
    if (lue === null || !estChef) return false
    return geste === 'poser' ? refusDeLaPose === null && aPoser !== null : lue.conservation !== null
  }

  function demander(geste: 'poser' | 'lever') {
    if (gesteEnCours.current || !offert(geste)) return
    setDemande({ dossierId, geste })
  }

  async function agir(geste: 'poser' | 'lever') {
    // Posé avant le `try` : dedans, le `return` d'un second clic sortirait par le `finally` et relâcherait le verrou du premier.
    if (gesteEnCours.current || !offert(geste)) return
    gesteEnCours.current = true
    const dossierEcrit = dossierId
    try {
      setEnCours(true)
      setAvis(null)
      const issue = geste === 'poser' ? await conserverLeDossier(dossierEcrit) : await leverLaConservation(dossierEcrit)
      setAvis(issue.ok
        ? { dossierId: dossierEcrit, erreur: null, fait: geste === 'poser' ? 'Le dossier est conservé ✓' : 'La conservation est levée ✓' }
        : { dossierId: dossierEcrit, erreur: echecDuGeste('Rien n’a changé', issue.message), fait: null })
      // Relu, quoi qu'il arrive : le départ tel que la base le voit maintenant.
      onDepartEcrit()
    } finally {
      gesteEnCours.current = false
      setEnCours(false)
      // La fenêtre se ferme avec le geste : son issue se dit dans la carte, où le focus perdu se rend.
      setDemande(null)
    }
  }

  return (
    <>
      <div ref={carte} className="card" style={{ maxWidth: 640, marginTop: 20 }} data-testid="depart-du-client">
        <h3 style={{ marginTop: 0 }}>{TITRE_DE_LA_CARTE}</h3>
        {lecture === null && <p className="muted">Chargement…</p>}
        {lecture?.etat === 'illisible' && (
          <p className="error-text" role="alert">
            Les paquets d’archive et la conservation du dossier n’ont pas pu être lus — {lecture.motif}. Aucun geste n’est offert
            tant qu’ils ne le sont pas.
          </p>
        )}
        {lue && (
          <>
            <p className="muted" style={{ marginTop: -8 }}>
              Au départ d’un client, le cabinet choisit entre deux voies.
            </p>
            <p data-testid="voie-remise">{ceQueDitLaRemise({ exercices: lue.exercices, manquants, conservation: lue.conservation, jour: aujourdHuiAParis() })}</p>
            <p data-testid="voie-conservation">{ceQueDitLaConservation({ conservation: lue.conservation, aPoser })}</p>
            {estChef ? (
              <>
                <div className="field-row" style={{ flexWrap: 'wrap', gap: 10 }}>
                  {lue.conservation === null ? (
                    <button
                      type="button" className="btn btn-outline btn-sm" disabled={enCours || refusDeLaPose !== null}
                      onClick={() => { demander('poser') }}
                    >
                      {enCours ? 'Enregistrement…' : 'Conserver le dossier dix ans'}
                    </button>
                  ) : (
                    <button type="button" className="btn btn-outline btn-sm" disabled={enCours} onClick={() => { demander('lever') }}>
                      {enCours ? 'Enregistrement…' : 'Lever la conservation'}
                    </button>
                  )}
                </div>
                {lue.conservation === null && refusDeLaPose !== null && (
                  <p className="muted" style={{ marginBottom: 0 }}>{refusDeLaPose}</p>
                )}
              </>
            ) : (
              <p className="muted" style={{ marginBottom: 0 }}>Seul un comptable en chef conserve un dossier ou lève sa conservation.</p>
            )}
          </>
        )}
        {/* L'issue du geste, HORS de la lecture : l'onglet relit le départ après le geste, et la lecture repasse par `null`
            (« Chargement… ») au moment même où le focus perdu se rend — rendue sous `lue`, elle manquait, et le focus allait au
            titre (relecture adverse du 04/12/2026). Elle reste le même élément quand la lecture revient. */}
        {erreur && <p className="error-text" role="alert" data-focus-apres-geste>{typo(erreur)}</p>}
        {fait && <p className="muted" role="status" data-focus-apres-geste>{typo(fait)}</p>}
      </div>
      {gesteDemande === 'poser' && aPoser !== null && (
        <ConfirmationDuDepart
          titre={`Conserver « ${dossierNom} » dix ans`}
          texte={confirmationDeLaConservation(dossierNom, aPoser)}
          boutonLabel={`Conserver jusqu’au ${dateDite(aPoser.jusquAu)}`}
          enCours={enCours}
          onConfirmer={() => { void agir('poser') }}
          onAnnuler={() => setDemande(null)}
        />
      )}
      {gesteDemande === 'lever' && lue?.conservation && (
        <ConfirmationDuDepart
          titre={`Lever la conservation de « ${dossierNom} »`}
          texte={confirmationDeLaLevee(dossierNom, lue.conservation.jusqu_au)}
          boutonLabel="Confirmer la levée"
          enCours={enCours}
          onConfirmer={() => { void agir('lever') }}
          onAnnuler={() => setDemande(null)}
        />
      )}
    </>
  )
}

// LA FENÊTRE DE CONFIRMATION DU DÉPART (04/12/2026, à la place de `window.confirm`). Une pure confirmation : rien ne s'y tape,
// donc rien ne se perd à la fermer (`saisieModifiee` nul) ; Échap et « Annuler » ne ferment jamais pendant l'écriture. Elle
// n'écrit rien elle-même et ne tient aucun verrou : la carte fait l'un et l'autre.
function ConfirmationDuDepart({ titre, texte, boutonLabel, enCours, onConfirmer, onAnnuler }: {
  titre: string
  texte: string
  boutonLabel: string
  enCours: boolean
  onConfirmer: () => void
  onAnnuler: () => void
}) {
  // Le focus, Tab et Échap de la fenêtre (FEN-Q1 : lib/focusApresGeste.ts, lib/clavierDesFenetres.ts).
  const fenetre = useFocusDeLaFenetre<HTMLDivElement>({
    fermer: onAnnuler,
    enCours: enCours,
    saisieModifiee: null,
  })
  return (
    <div style={overlayStyle}>
      <div ref={fenetre} className="card" role="dialog" aria-modal="true" aria-labelledby="fenetre-depart-du-client" style={{ width: 'min(480px, 92vw)', maxHeight: '92vh', overflowY: 'auto' }}>
        <h2 id="fenetre-depart-du-client" style={{ marginTop: 0 }}>{titre}</h2>
        <p>{texte}</p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-outline" onClick={onAnnuler} disabled={enCours}>Annuler</button>
          <button type="button" className="btn btn-primary" onClick={onConfirmer} disabled={enCours}>
            {enCours ? 'Enregistrement…' : boutonLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

const overlayStyle: CSSProperties = {
  position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 60, padding: 20,
}
