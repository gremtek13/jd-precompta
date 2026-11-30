import { useEffect, useRef, useState } from 'react'
import {
  PURGES_DE_MINIMISATION_PREVUES, confirmationDeLaPurge, phraseDeLIssue, phraseDuCompte, type IssueDeLaPurge, type Purgeable,
  type QuoiPurger,
} from '../../lib/purgesDeMinimisation'
import { lireLaPurgeableDuDossier, purgerDuDossier } from '../../lib/purgesDeMinimisationLecture'
import { useDerniereLecture } from '../../lib/derniereLecture'

// LES DEUX PURGES DE MINIMISATION, À L'ÉCRAN (RGPD5-Q1 et Q2 (A), migration `purges_de_minimisation` en production depuis le
// 29/11/2026, 270). Deux sections de l'onglet Informations, au cabinet seul (la base ne répond qu'à `admin_du_dossier`) :
//   - les empreintes des lots de télétransmission, section du module « assurance maladie », montée là seulement où la section
//     des paiements se montre (la règle de lib/sectionAssuranceMaladie.ts, jugée par l'onglet) ;
//   - les conversations de l'assistant, section du module « assistant ».
// Chacune lit son compte par sa fonction : « Chargement… » avant, l'échec dit, zéro dit « rien à purger » sans bouton. Le
// bouton ne part qu'après une confirmation qui NOMME ce qui part et dit que cela ne se défait pas, sous un verrou `useRef` ;
// ce que la base a retiré se dit, puis le compte se relit. Rien ne se purge seul : la base ne le fait jamais, l'écran non plus.

/** Ce que la section a lu, avec le dossier pour lequel elle l'a lu : une lecture d'un autre dossier ne se montre jamais. */
interface Lu {
  dossierId: string
  purgeable: Purgeable
}

/** Ce que la dernière purge a rendu, pour le dossier où elle est partie. */
interface Dit {
  dossierId: string
  issue: IssueDeLaPurge
}

function SectionDeLaPurge({ quoi, dossierId, titre, explication }: {
  quoi: QuoiPurger
  dossierId: string
  titre: string
  explication: string
}) {
  const [lu, setLu] = useState<Lu | null>(null)
  const [dit, setDit] = useState<Dit | null>(null)
  const [enCours, setEnCours] = useState(false)
  // Le verrou d'exécution, en `useRef` : `enCours` ne prend effet qu'au rendu suivant, et deux clics du même rendu
  // enverraient deux purges (la seconde ne retirerait rien, mais dirait « aucune » à la place de la première).
  const purgeEnCours = useRef(false)
  // Seule la dernière lecture partie écrit (lib/derniereLecture.ts) : la relecture d'après une purge comprise.
  const commencerLecture = useDerniereLecture()

  async function lire() {
    const courante = commencerLecture()
    const purgeable = await lireLaPurgeableDuDossier(quoi, dossierId)
    if (!courante()) return
    setLu({ dossierId, purgeable })
  }

  useEffect(() => {
    if (!PURGES_DE_MINIMISATION_PREVUES) return
    void lire()
  }, [dossierId, quoi])

  if (!PURGES_DE_MINIMISATION_PREVUES) return null
  const purgeable = lu !== null && lu.dossierId === dossierId ? lu.purgeable : null
  const issue = dit !== null && dit.dossierId === dossierId ? dit.issue : null
  if (purgeable?.etat === 'non_offerte') return null

  async function lancer() {
    if (purgeEnCours.current) return
    // Seconde ceinture : le bouton ne se rend que sur un compte lu et non nul.
    if (purgeable?.etat !== 'lu') return
    purgeEnCours.current = true
    setEnCours(true)
    setDit(null)
    const pourLeDossier = dossierId
    try {
      // Relecture adverse du 30/11/2026 : le compte se RELIT avant la confirmation. Lu au montage seulement, il pouvait dater
      // de la veille — une conversation passée depuis à ses douze mois, une année à son an de validation —, et la confirmation
      // nommait moins que ce que la purge, qui juge à l'horloge de la base, retire. Relu, il se montre ; nul ou illisible,
      // rien ne se demande. (La base purge encore ce qu'elle juge au moment du clic : l'issue dit le nombre retiré.)
      const courante = commencerLecture()
      const frais = await lireLaPurgeableDuDossier(quoi, pourLeDossier)
      if (!courante()) return
      setLu({ dossierId: pourLeDossier, purgeable: frais })
      if (frais.etat !== 'lu') return
      const confirmation = confirmationDeLaPurge(quoi, frais.nombre)
      if (confirmation === null || !window.confirm(confirmation)) return
      const resultat = await purgerDuDossier(quoi, pourLeDossier)
      setDit({ dossierId: pourLeDossier, issue: resultat })
      await lire()
    } finally {
      purgeEnCours.current = false
      setEnCours(false)
    }
  }

  return (
    <div className="card" style={{ maxWidth: 640, marginBottom: 20 }} data-testid={`purge-${quoi}`}>
      <h3 style={{ marginTop: 0 }}>{titre}</h3>
      <p className="muted" style={{ marginTop: -8 }}>{explication}</p>
      {purgeable === null && <p className="muted">Chargement…</p>}
      {purgeable?.etat === 'illisible' && (
        <p className="error-text">
          Ce qu’une purge retirerait n’a pas pu être lu ({purgeable.message}) : rien ne s’offre tant que ce n’est pas lu.
        </p>
      )}
      {purgeable?.etat === 'lu' && <p style={{ marginBottom: purgeable.nombre > 0 ? undefined : 0 }}>{phraseDuCompte(quoi, purgeable.nombre)}</p>}
      {purgeable?.etat === 'lu' && purgeable.nombre > 0 && (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-danger" disabled={enCours} onClick={() => { void lancer() }}>
            {enCours ? 'Purge…' : quoi === 'empreintes' ? 'Purger les empreintes' : 'Purger les conversations'}
          </button>
        </div>
      )}
      {issue !== null && (
        <p role="status" className={issue.etat === 'faite' ? 'muted' : 'error-text'} style={{ marginBottom: 0 }}>
          {phraseDeLIssue(issue)}
        </p>
      )}
    </div>
  )
}

/** La purge des empreintes des lots de télétransmission (RGPD5-Q1 (A)) : une section du module « assurance maladie ». */
export function PurgeDesEmpreintesAssuranceMaladie({ dossierId }: { dossierId: string }) {
  return (
    <SectionDeLaPurge
      quoi="empreintes" dossierId={dossierId} titre="Empreintes des lots de télétransmission"
      explication={'Un an après la validation de toutes les années d’un import du facturé, l’empreinte de ses lots ne sert plus '
        + 'qu’à refuser de réimporter un lot : elle peut être purgée. L’import et ses totaux restent.'}
    />
  )
}

/** La purge des conversations de l'assistant (RGPD5-Q2 (A)) : une section du module « assistant ». */
export function PurgeDesConversationsDeLAssistant({ dossierId }: { dossierId: string }) {
  return (
    <SectionDeLaPurge
      quoi="conversations" dossierId={dossierId} titre="Conversations de l’assistant"
      explication={'Une conversation dont le dernier message a plus de douze mois peut être purgée, entière, avec tous ses '
        + 'messages.'}
    />
  )
}
