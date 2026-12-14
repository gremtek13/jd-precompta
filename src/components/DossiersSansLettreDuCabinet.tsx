import { Link } from 'react-router-dom'
import { dossiersSansLettreEnVigueur, phraseDesDossiersSansLettre } from '../lib/contratAvantLaMission'
import { aujourdHuiAParis } from '../lib/format'
import { useLettresDuCabinet } from '../lib/lettresDeMissionLecture'

// LES DOSSIERS SANS LETTRE DE MISSION EN VIGUEUR, AU TABLEAU DE BORD (OEC9-Q3 (A), réponse du cabinet du 07/12/2026) : une
// ligne qui les compte et mène à l'écran des lettres (l'onglet Informations du dossier du cabinet, lib/contratAvantLaMission.ts).
// Sa lecture est celle de cet écran (`useLettresDuCabinet`), faite en entier ; lue en partie ou refusée, la ligne le dit sans
// rien compter ; zéro, elle se tait. Hors de la grille, comme les RIB à confirmer : sa panne ne tait qu'elle.
export default function DossiersSansLettreDuCabinet({ dossiersDuCabinet, actif, className }: {
  /** Les dossiers du cabinet désignés, lus avec la liste : un par cabinet que le compte suit. */
  dossiersDuCabinet: readonly string[]
  /** Faux tant que la liste n'est pas revenue, ou le module des honoraires fermé : rien ne se lit. */
  actif: boolean
  className: string
}) {
  return <>{dossiersDuCabinet.map((id) => <LigneDuCabinet key={id} dossierId={id} actif={actif} className={className} />)}</>
}

function LigneDuCabinet({ dossierId, actif, className }: { dossierId: string; actif: boolean; className: string }) {
  const lecture = useLettresDuCabinet(dossierId, actif, 0)
  if (lecture === null || lecture.dossierId !== dossierId) return null
  const lien = <Link to={`/dossiers/${dossierId}/informations`} className="btn btn-outline btn-sm">Voir les lettres de mission</Link>
  if (lecture.etat === 'illisible') {
    return (
      <p className={`muted ${className}`} title={lecture.motif} data-testid="dossiers-sans-lettre">
        Les lettres de mission n’ont pas pu être lues : les dossiers qu’aucune ne couvre ne se comptent pas ici. {lien}
      </p>
    )
  }
  const phrase = phraseDesDossiersSansLettre(dossiersSansLettreEnVigueur(lecture.clients, lecture.lettres, aujourdHuiAParis(), lecture.conserves).length)
  if (phrase === null) return null
  return (
    <div className={`card ${className}`} role="status" data-testid="dossiers-sans-lettre"
      style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
      <span>{phrase}</span>{lien}
    </div>
  )
}
