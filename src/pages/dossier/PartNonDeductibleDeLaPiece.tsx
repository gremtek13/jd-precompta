import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { messageErreur } from '../../lib/messageErreur'
import { gesteDuCabinetCoupe } from '../../lib/coupureDuReseau'
import { formatMoney } from '../../lib/format'
import { useDerniereLecture } from '../../lib/derniereLecture'
import { useFocusApresGeste } from '../../lib/focusApresGeste'
import { PART_NON_DEDUCTIBLE_PREVUE, type RaisonPartNonDeductible } from '../../lib/partNonDeductible'
import { lireLaPartDeLaPiece, type LectureDeLaPart } from '../../lib/partNonDeductibleLecture'
import {
  confirmationDeLaPose, confirmationDuRetraitDeLaPart, gestesDeLaPart, jugerLaPart, LIBELLES_DES_RAISONS,
  partDite, PHRASE_DE_LA_PART, REFUS_DE_LA_GARDE_SOUS_LA_PART, saisieDeLaPartEnPlace,
} from '../../lib/partNonDeductibleVue'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'

// LA PART NON DÉDUCTIBLE D'UNE PIÈCE, DANS SA FICHE (conception 64, § 8, point 4), côté cabinet. Montée par FichePiece pour une
// pièce d'achat ou une note de frais déjà enregistrée, et sous `PART_NON_DEDUCTIBLE_PREVUE` seulement (baissé : la migration n'est
// pas appliquée ; le composant le vérifie aussi, et ne lit rien). La règle et les mots vivent dans lib/partNonDeductibleVue.ts ;
// ici, l'affichage et trois gestes — poser une part de repas, poser une part d'usage mixte, retirer —, chacun par sa fonction SQL
// seule, sous le verrou `partEnCours` posé avant le `try` et relâché après la relecture, son erreur lue et dite. La part se calcule
// sur la pièce RELUE (son TTC et sa date en base, jamais la saisie non enregistrée de la fiche) ; la base la recalcule et refuse
// une part qui ne serait plus la sienne : c'est la version que le geste retient. Une lecture ratée n'offre aucun geste. Tous ses
// boutons sont `type="button"`, et Entrée dans un champ n'enregistre pas la fiche : la fiche est un formulaire.

interface Props {
  dossierId: string
  pieceId: string
  /** La phrase de la fiche quand un exercice validé fige la pièce (`piecesFigees`), sinon null. */
  figeePar: string | null
  /**
   * Après un geste réussi ou peut-être fait : les fonctions de la part écrivent sur la ligne de la pièce, et la base y avance sa
   * version (`updated_at`). La fiche, qui retient cette version à son enregistrement, la relit ici, sans quoi « Valider » se
   * refuserait comme « changée depuis ». Attendu avant de relâcher le verrou de la section.
   */
  apresUnGeste: () => Promise<void>
}

export default function PartNonDeductibleDeLaPiece(props: Props) {
  return PART_NON_DEDUCTIBLE_PREVUE ? <SectionDeLaPart {...props} /> : null
}

// Entrée dans un champ de la section soumettrait la fiche entière.
const sansSoumettre = (e: KeyboardEvent<HTMLElement>) => { if (e.key === 'Enter') e.preventDefault() }

function SectionDeLaPart({ dossierId, pieceId, figeePar, apresUnGeste }: Props) {
  const [lecture, setLecture] = useState<LectureDeLaPart | null>(null)
  // Aucune raison d'emblée (PND-RAISON-Q1 (A)) : le cabinet la choisit, rien ne se pose sans elle.
  const [raison, setRaison] = useState<RaisonPartNonDeductible | null>(null)
  const [nombreDeRepas, setNombreDeRepas] = useState('')
  const [pourcentage, setPourcentage] = useState('')
  const [message, setMessage] = useState<{ genre: 'ok' | 'erreur'; texte: string } | null>(null)
  const partEnCours = useRef(false)
  const [occupe, setOccupe] = useState(false)
  const commencer = useDerniereLecture()
  const conteneur = useFocusApresGeste<HTMLDivElement>(occupe)

  // La lecture de l'ouverture et celle d'après un geste prennent chacune leur numéro : la dernière partie écrit seule.
  // Chaque lecture revenue range aussi la saisie sur la part en place : « Remplacer la part » s'ouvre sur son genre et ses valeurs
  // (un usage mixte ne s'ouvre plus sur les repas), y compris après un geste, sur la part que la base vient de rendre.
  const recevoir = useCallback((l: LectureDeLaPart) => {
    setLecture(l)
    if (l.etat !== 'lue') return
    const saisie = saisieDeLaPartEnPlace(l.piece)
    setRaison(saisie.raison)
    setNombreDeRepas(saisie.nombreDeRepas)
    setPourcentage(saisie.pourcentage)
  }, [])

  useEffect(() => {
    const courante = commencer()
    void lireLaPartDeLaPiece(dossierId, pieceId).then((l) => { if (courante()) recevoir(l) })
  }, [commencer, recevoir, dossierId, pieceId])

  async function relire() {
    const courante = commencer()
    const lue = await lireLaPartDeLaPiece(dossierId, pieceId)
    if (!courante()) return
    recevoir(lue)
  }

  const lue = lecture !== null && lecture.etat === 'lue' && lecture.dossierId === dossierId && lecture.pieceId === pieceId ? lecture : null
  const piece = lue?.piece ?? null
  const gestes = piece !== null && lue !== null ? gestesDeLaPart(piece, { figeePar, immobilisee: lue.immobilisee }) : null
  const dite = piece !== null ? partDite(piece) : null
  const jugee = piece === null ? null : jugerLaPart(piece, raison, nombreDeRepas, pourcentage)

  async function poser() {
    if (partEnCours.current) return
    if (piece === null || gestes === null || gestes.poser !== null || jugee === null || !jugee.ok) return
    if (!window.confirm(confirmationDeLaPose(piece, jugee))) return
    partEnCours.current = true
    setOccupe(true)
    setMessage(null)
    try {
      const { appel } = jugee
      const { error } = appel.fonction === 'poser_part_des_repas'
        ? await supabase.rpc('poser_part_des_repas', appel.args)
        : await supabase.rpc('poser_part_d_usage_mixte', appel.args)
      setMessage(error
        // Une réponse perdue n'est pas un refus : la base a pu poser la part (relecture adverse du 12/12/2026) ; relue juste après.
        ? { genre: 'erreur', texte: gesteDuCabinetCoupe(error, 'la part est peut-être posée', 'la pièce') ?? `La part n’est pas posée : ${messageErreur(error, 'refus de la base.')}` }
        : { genre: 'ok', texte: 'La part personnelle est posée.' })
      if (!error) { setNombreDeRepas(''); setPourcentage('') }
      await relire()
      await apresUnGeste()
    } finally {
      partEnCours.current = false
      setOccupe(false)
    }
  }

  async function retirer() {
    if (partEnCours.current) return
    if (piece === null || gestes === null || gestes.retirer !== null) return
    if (!window.confirm(confirmationDuRetraitDeLaPart(piece))) return
    partEnCours.current = true
    setOccupe(true)
    setMessage(null)
    try {
      const { error } = await supabase.rpc('retirer_part_personnelle', { p_piece_id: piece.id })
      setMessage(error
        ? { genre: 'erreur', texte: gesteDuCabinetCoupe(error, 'la part est peut-être retirée', 'la pièce') ?? `La part n’est pas retirée : ${messageErreur(error, 'refus de la base.')}` }
        : { genre: 'ok', texte: 'La part personnelle est retirée : la pièce entière compte de nouveau.' })
      await relire()
      await apresUnGeste()
    } finally {
      partEnCours.current = false
      setOccupe(false)
    }
  }

  return (
    <div className="field" aria-label="Part non déductible" ref={conteneur}>
      <strong>Part non déductible</strong>
      {lecture === null || (lecture.etat !== 'fermee' && (lecture.dossierId !== dossierId || lecture.pieceId !== pieceId)) ? (
        <p className="muted" style={{ margin: '4px 0' }}>Chargement…</p>
      ) : lecture.etat === 'fermee' ? null : lecture.etat === 'illisible' ? (
        <BandeauLecturePartielle quoi="La part non déductible de la pièce" accord="lue" motif={lecture.motif}
          consequence="Elle ne se dit, ne se pose ni ne se retire d’ici." />
      ) : piece !== null && gestes !== null && jugee !== null && (
        <>
          {dite === null ? (
            <p className="muted" style={{ margin: '4px 0' }}>Aucune part personnelle : la pièce entière compte en charge.</p>
          ) : (
            <>
              <p style={{ margin: '4px 0' }}>
                {dite.raison} : {dite.personnelle} personnels,{' '}
                {dite.deductible} déductibles (posée le {dite.poseeLe}).
              </p>
              <p className="muted" style={{ margin: '4px 0' }}>{dite.detail}</p>
              {dite.phraseArrondi && <p className="muted" style={{ margin: '4px 0' }}>{dite.phraseArrondi}</p>}
              <p className="muted" style={{ margin: '4px 0' }}>{REFUS_DE_LA_GARDE_SOUS_LA_PART}</p>
            </>
          )}

          {gestes.poser !== null ? (
            <p className="muted" style={{ margin: '4px 0' }} data-refus-de-la-part="">{gestes.poser}</p>
          ) : (
            <>
              <div className="field-row aligne-bas" style={{ flexWrap: 'wrap' }}>
                {/* La raison prend la largeur de son texte (« Repas pris sur le lieu d’exercice » se coupait à la moitié de la rangée,
                    dans la fiche d'une pièce, banc du 18/12/2026) ; le nombre de repas passe alors à la ligne. */}
                <label className="field champ-a-son-texte">
                  Raison
                  <select value={raison ?? ''} disabled={occupe}
                    onChange={(e) => setRaison(e.target.value === '' ? null : e.target.value as RaisonPartNonDeductible)}>
                    <option value="">— choisir —</option>
                    <option value="repas">{LIBELLES_DES_RAISONS.repas}</option>
                    <option value="usage_mixte">{LIBELLES_DES_RAISONS.usage_mixte}</option>
                  </select>
                </label>
                {raison === null ? null : raison === 'repas' ? (
                  <label className="field">
                    Nombre de repas de la note
                    <input inputMode="numeric" value={nombreDeRepas} disabled={occupe} onKeyDown={sansSoumettre}
                      onChange={(e) => setNombreDeRepas(e.target.value)} />
                  </label>
                ) : (
                  <label className="field">
                    Part professionnelle (%)
                    <input inputMode="numeric" value={pourcentage} placeholder="70" disabled={occupe} onKeyDown={sansSoumettre}
                      onChange={(e) => setPourcentage(e.target.value)} />
                  </label>
                )}
              </div>
              {jugee.ok ? (
                <>
                  <p style={{ margin: '4px 0' }}>
                    Part personnelle : {formatMoney(jugee.personnelleCentimes / 100)} ; part déductible :{' '}
                    {formatMoney(jugee.deductibleCentimes / 100)}.
                  </p>
                  <p className="muted" style={{ margin: '4px 0' }}>{jugee.detail}</p>
                  {jugee.phraseArrondi && <p className="muted" style={{ margin: '4px 0' }}>{jugee.phraseArrondi}</p>}
                  <p className="muted" style={{ margin: '4px 0' }}>{PHRASE_DE_LA_PART}</p>
                </>
              ) : (
                <p className={jugee.vide ? 'muted' : 'error-text'} style={{ margin: '4px 0' }} data-refus-de-la-part="">{jugee.refus}</p>
              )}
            </>
          )}
          {gestes.retirer !== null && gestes.poser === null && dite !== null && (
            <p className="muted" style={{ margin: '4px 0' }}>{gestes.retirer}</p>
          )}

          {message !== null && (message.genre === 'ok'
            ? <p role="status" style={{ margin: '4px 0' }} data-focus-apres-geste="">{message.texte}</p>
            : <p className="error-text" role="alert" data-focus-apres-geste="">{message.texte}</p>)}

          {(gestes.poser === null || (dite !== null && gestes.retirer === null)) && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {gestes.poser === null && (
                <button type="button" className="btn btn-primary btn-sm" disabled={occupe || !jugee.ok} onClick={() => { void poser() }}>
                  {occupe ? 'Enregistrement…' : dite === null ? 'Poser la part' : 'Remplacer la part'}
                </button>
              )}
              {dite !== null && gestes.retirer === null && (
                <button type="button" className="btn btn-danger btn-sm" disabled={occupe} onClick={() => { void retirer() }}>
                  Retirer la part
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
