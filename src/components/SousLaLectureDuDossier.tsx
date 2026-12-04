import type { ReactNode } from 'react'
import { useAuth } from '../context/AuthContext'
import { usePorteeDesLectures } from '../lib/lecturesDuClientLecture'
import { PHRASE_DE_LA_ROUTE_FERMEE, phraseDeLaPorteeIllisible } from '../lib/lecturesDuClient'

// La porte d'une route du client qui ne lit que ce que B6c ferme sans la case « Dossier » (« Mes informations », « Mes
// demandes », « Mon échéancier » ; conception 61, § 6.6). L'écran ne se MONTE que sur la case relue et vraie : avant, aucune de
// ses lectures ne part, et aucun de ses gestes (« Mes informations » et « Mes demandes » écrivent) ne s'offre. Fermée, la page
// le dit ; illisible, aussi — jamais un écran vide. Baissé (`resserrees`), la porte n'existe pas : l'écran d'hier, sans appel.
export default function SousLaLectureDuDossier({ titre, resserrees, children }: {
  titre: string
  resserrees: boolean
  children: ReactNode
}) {
  const { dossierActifId } = useAuth()
  const portee = usePorteeDesLectures(dossierActifId, resserrees)
  if (portee.etat === 'dossier') return <>{children}</>
  return (
    <>
      <div className="topbar"><h1>{titre}</h1></div>
      {portee.etat === 'en_cours'
        ? <p className="muted">Chargement…</p>
        : portee.etat === 'illisible'
          ? <p className="error-text" role="alert" title={portee.motif}>{phraseDeLaPorteeIllisible()}</p>
          : <p className="muted" role="status">{PHRASE_DE_LA_ROUTE_FERMEE}</p>}
    </>
  )
}
