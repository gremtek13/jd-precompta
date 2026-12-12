import { useEffect, useRef, useState, type ReactNode } from 'react'
import { supabase } from '../../lib/supabase'
import { messageErreur } from '../../lib/messageErreur'
import { formatDate } from '../../lib/format'
import { useDerniereLecture } from '../../lib/derniereLecture'
import { useFocusApresGeste } from '../../lib/focusApresGeste'
import { AUCUNE_LIGNE_RETIREE } from '../../lib/versionLue'
import { lireLesNaturesDeRecette, type LectureDesNaturesDeRecette } from '../../lib/naturesDeRecetteLecture'
import {
  confirmationDeLaCase, PHRASE_DE_LA_CASE, PHRASE_HORS_DE_LA_FRANCHISE, REFUS_CASE_DEJA_COCHEE,
} from '../../lib/naturesDeRecetteVue'
import type { StatutTva } from '../../lib/types'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'

// LA CASE « PROFESSION À SEUILS PROPRES » D'UN DOSSIER (TVA4-Q1 (A) ; la migration `natures_de_recette_et_seuils_propres`, la
// préparée 39, PAS APPLIQUÉE), côté cabinet, dans l'onglet TVA, sous la carte du statut. Montée sous
// `NATURES_ET_SEUILS_PROPRES_PREVUS` (ce composant reçoit le drapeau et, baissé, ne rend ni ne lit rien). Deux gestes — cocher (une
// insertion qui lit sa ligne), décocher (une suppression qui lit la ligne retirée) —, chacun sous le verrou `caseEnCours` posé avant
// le `try` et relâché après la relecture, son erreur lue et dite ; aucun geste sur une lecture partielle. La case n'a aucune
// branche client. Les mots : lib/naturesDeRecetteVue.ts.

interface Props {
  dossierId: string
  /** Le statut de TVA du dossier : hors de la franchise, la case se dit sans effet. */
  statut: StatutTva | null
  /** Le drapeau de la migration (`NATURES_ET_SEUILS_PROPRES_PREVUS`), que l'onglet passe : baissé, rien ne se lit ni ne s'affiche. */
  prevus: boolean
}

export default function SeuilsPropresDeLaFranchise(props: Props) {
  return props.prevus ? <CaseDesSeuilsPropres key={props.dossierId} {...props} /> : null
}

function CaseDesSeuilsPropres({ dossierId, statut }: Props) {
  const [lecture, setLecture] = useState<LectureDesNaturesDeRecette | null>(null)
  const [message, setMessage] = useState<{ genre: 'ok' | 'erreur'; texte: string } | null>(null)
  const caseEnCours = useRef(false)
  const [occupe, setOccupe] = useState(false)
  const commencer = useDerniereLecture()
  const conteneur = useFocusApresGeste<HTMLDivElement>(occupe)

  useEffect(() => {
    const courante = commencer()
    void lireLesNaturesDeRecette(dossierId, false).then((l) => { if (courante()) setLecture(l) })
  }, [commencer, dossierId])

  async function relire() {
    const courante = commencer()
    const lue = await lireLesNaturesDeRecette(dossierId, false)
    if (courante()) setLecture(lue)
  }

  const lues = lecture !== null && lecture.dossierId === dossierId && lecture.etat === 'lues' ? lecture : null

  async function cocher() {
    if (caseEnCours.current) return
    if (lues === null) return
    // La clé de la table refuserait une seconde ligne : l'écran le dit avant le clic, sur la lecture entière.
    if (lues.seuilsPropres !== null) { setMessage({ genre: 'erreur', texte: REFUS_CASE_DEJA_COCHEE }); return }
    if (!window.confirm(confirmationDeLaCase(true))) return
    caseEnCours.current = true
    setOccupe(true)
    setMessage(null)
    try {
      // Ni l'auteur ni la date de la pose : la base les tient (la garde).
      const { data, error } = await supabase.from('professions_a_seuils_propres')
        .insert({ dossier_id: dossierId }).select('dossier_id').maybeSingle()
      const refus = error ?? (data === null ? { message: 'la base n’a pas rendu la ligne écrite' } : null)
      setMessage(refus
        ? { genre: 'erreur', texte: `La case n’est pas cochée : ${messageErreur(refus, 'refus de la base.')}` }
        : { genre: 'ok', texte: 'La case « profession à seuils propres » est cochée pour ce dossier.' })
      await relire()
    } finally {
      caseEnCours.current = false
      setOccupe(false)
    }
  }

  async function decocher() {
    if (caseEnCours.current) return
    if (lues === null || lues.seuilsPropres === null) return
    if (!window.confirm(confirmationDeLaCase(false))) return
    caseEnCours.current = true
    setOccupe(true)
    setMessage(null)
    try {
      const { data, error } = await supabase.from('professions_a_seuils_propres')
        .delete().eq('dossier_id', dossierId).select('dossier_id').maybeSingle()
      const refus = error ?? (data === null ? AUCUNE_LIGNE_RETIREE : null)
      setMessage(refus
        ? { genre: 'erreur', texte: `La case n’est pas décochée : ${messageErreur(refus, 'refus de la base.')}` }
        : { genre: 'ok', texte: 'La case « profession à seuils propres » est décochée pour ce dossier.' })
      await relire()
    } finally {
      caseEnCours.current = false
      setOccupe(false)
    }
  }

  let corps: ReactNode
  if (lecture === null || lecture.dossierId !== dossierId) {
    corps = <p className="muted" style={{ margin: '8px 0 0' }}>Chargement…</p>
  } else if (lecture.etat === 'absentes') {
    return null
  } else if (lues === null) {
    corps = (
      <BandeauLecturePartielle quoi="La case « profession à seuils propres »" accord="lue"
        motif={lecture.etat === 'illisibles' ? lecture.motif : 'lecture incomplète'}
        consequence="Elle ne se coche ni ne se décoche d’ici, et le point de la franchise de la Vue d’ensemble se tait." />
    )
  } else {
    const cochee = lues.seuilsPropres
    corps = (
      <>
        <label className="filtre-a-cocher" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', margin: '6px 0' }}>
          <input type="checkbox" checked={cochee !== null} disabled={occupe}
            onChange={() => { void (cochee !== null ? decocher() : cocher()) }} />
          Profession à seuils propres (art. 293 B, I bis du CGI)
        </label>
        {cochee !== null && <p className="muted" style={{ margin: '2px 0' }}>Cochée le {formatDate(cochee.pose_le)}.</p>}
        {statut !== 'franchise' && <p className="muted" style={{ margin: '2px 0' }}>{PHRASE_HORS_DE_LA_FRANCHISE}</p>}
      </>
    )
  }

  return (
    <div className="card" style={{ maxWidth: 760, marginTop: 20 }} aria-label="Seuils propres de la franchise en base" ref={conteneur}>
      <h3 style={{ marginTop: 0 }}>Seuils propres de la franchise en base</h3>
      <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>{PHRASE_DE_LA_CASE}</p>
      {corps}
      {message !== null && (message.genre === 'ok'
        ? <p role="status" style={{ margin: '4px 0' }} data-focus-apres-geste="">{message.texte}</p>
        : <p className="error-text" role="alert" data-focus-apres-geste="">{message.texte}</p>)}
    </div>
  )
}
