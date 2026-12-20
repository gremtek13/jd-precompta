import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import ChampNombre from '../../components/ChampNombre'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'
import { messageErreur } from '../../lib/messageErreur'
import { gesteDuCabinetCoupe } from '../../lib/coupureDuReseau'
import { anneeDe } from '../../lib/format'
import { useDerniereLecture } from '../../lib/derniereLecture'
import { useFocusApresGeste } from '../../lib/focusApresGeste'
import { AUCUNE_LIGNE_RETIREE, retenirLaVersionLue } from '../../lib/versionLue'
import { useExercicesValides } from '../../context/ExercicesValidesContext'
import { lireLesPartsDeLaSection, type LectureDeLaSectionDesParts } from '../../lib/partProfessionnelleDesBiensLecture'
import type { PartProfessionnelleEnBase } from '../../lib/partProfessionnelleDesBiens'
import {
  confirmationDeLaPose, confirmationDuRetrait, dotationDeLAnneeEnCentimes, gesteRetenuDeLAnnee, jugerLaPart, partDite, phraseDeCC,
  refusDuBien, REGLES_D_UN_TERME_DE_LA_FRACTION, REGLES_DU_POURCENTAGE_DE_LA_PART, saisieDeLaPart, saisieProposee, SAISIE_VIERGE,
  type SaisieDeLaPart,
} from '../../lib/partProfessionnelleDesBiensVue'
import { partageDeLaDotation } from '../../lib/partProfessionnelleDesBiens'

// LA PART PROFESSIONNELLE DES BIENS À USAGE MIXTE, SOUS LE REGISTRE (conception 71, § 7 ; MIXTE3), côté cabinet. Montée par l'onglet
// Immobilisations sous `PART_PROFESSIONNELLE_DES_BIENS_PREVUE` seulement (baissé : la préparée 65 n'est pas appliquée ; ce composant
// reçoit le drapeau et, baissé, ne rend ni ne lit rien). Pour l'exercice affiché par l'onglet, chaque bien du registre acquis au
// plus tard cette année-là : sa part (une année sans ligne est toute professionnelle, R1), ce qu'elle change à CC, et trois gestes —
// dire, modifier (la version lue retenue, `modifiee_le`), retirer —, chacun sous le verrou `partEnCours` posé avant le `try` et
// relâché après la relecture, son erreur lue et dite. Une année figée, un bien suivi comme véhicule aux frais réels (R4) ou une
// lecture ratée ne laissent aucun geste. La règle et les mots vivent dans lib/partProfessionnelleDesBiensVue.ts.

interface Props {
  dossierId: string
  /** L'exercice affiché par l'onglet ; nul sous « Toutes ». */
  annee: number | null
  /** Le drapeau de la migration (`PART_PROFESSIONNELLE_DES_BIENS_PREVUE`) : baissé, rien ne se lit ni ne s'affiche. */
  prevues: boolean
}

export default function PartsProfessionnellesDesBiens(props: Props) {
  // Clée par dossier et par année : une saisie en cours ne suit pas l'exercice qui change.
  return props.prevues ? <SectionDesParts key={`${props.dossierId}:${String(props.annee)}`} {...props} /> : null
}

function SectionDesParts({ dossierId, annee }: Props) {
  const { anneesValidees } = useExercicesValides()
  const [lecture, setLecture] = useState<LectureDeLaSectionDesParts | null>(null)
  const [bienOuvert, setBienOuvert] = useState<string | null>(null)
  const [saisie, setSaisie] = useState<SaisieDeLaPart>(SAISIE_VIERGE)
  const [message, setMessage] = useState<{ genre: 'ok' | 'erreur'; texte: string } | null>(null)
  const partEnCours = useRef(false)
  const [occupe, setOccupe] = useState(false)
  const commencer = useDerniereLecture()
  const conteneur = useFocusApresGeste<HTMLDivElement>(occupe)

  useEffect(() => {
    const courante = commencer()
    void lireLesPartsDeLaSection(dossierId).then((l) => { if (courante()) setLecture(l) })
  }, [commencer, dossierId])

  async function relire() {
    const courante = commencer()
    const lue = await lireLesPartsDeLaSection(dossierId)
    if (courante()) setLecture(lue)
  }

  const lus = lecture !== null && lecture.dossierId === dossierId && lecture.etat === 'lues' ? lecture : null
  const gel = annee === null ? null : gesteRetenuDeLAnnee(annee, anneesValidees, 'poser')
  const biensDeLAnnee = lus === null || annee === null ? [] : lus.biens.filter((b) => anneeDe(b.date_acquisition) <= annee)
  const partDe = (bienId: string) => lus?.parts.find((p) => p.immobilisation_id === bienId && p.annee === annee) ?? null
  const bienEdite = biensDeLAnnee.find((b) => b.id === bienOuvert) ?? null
  const remplace = bienEdite === null ? null : partDe(bienEdite.id)
  const jugee = lus === null || annee === null || bienEdite === null ? null : jugerLaPart(saisie, {
    dossierId, annee, anneesValidees, bien: bienEdite, dateDeSortie: lus.sorties.get(bienEdite.id) ?? null,
    vehiculesAuReel: lus.vehiculesAuReel, parts: lus.parts, remplace,
  })

  function ouvrir(bienId: string, part: PartProfessionnelleEnBase | null) {
    if (lus === null || annee === null) return
    setBienOuvert(bienId)
    setSaisie(part !== null ? saisieDeLaPart(part) : saisieProposee(lus.parts, bienId, annee))
    setMessage(null)
  }
  const fermer = () => { setBienOuvert(null); setSaisie(SAISIE_VIERGE) }

  async function enregistrer() {
    if (partEnCours.current) return
    if (jugee === null || !jugee.ok || bienEdite === null) return
    const remplacee = remplace
    if (!window.confirm(confirmationDeLaPose(bienEdite, jugee, remplacee !== null))) return
    partEnCours.current = true
    setOccupe(true)
    setMessage(null)
    try {
      if (remplacee === null) {
        const { error } = await supabase.from('parts_professionnelles_des_biens').insert(jugee.ligne)
        setMessage(error
          ? { genre: 'erreur', texte: gesteDuCabinetCoupe(error, 'la part est peut-être posée')
            ?? `La part n’est pas posée : ${messageErreur(error, 'refus de la base.')}` }
          : { genre: 'ok', texte: `La part professionnelle de ${bienEdite.libelle} en ${jugee.ligne.annee} est ${partDite(jugee.fraction)}.` })
        if (!error) fermer()
      } else {
        // Ni le dossier, ni le bien, ni l'année ne changent (la garde) : la modification ne réécrit que la fraction.
        const { data, error } = await retenirLaVersionLue(
          supabase.from('parts_professionnelles_des_biens').update({
            part_pro_numerateur: jugee.ligne.part_pro_numerateur, part_pro_denominateur: jugee.ligne.part_pro_denominateur,
          }).eq('id', remplacee.id), { modifiee_le: remplacee.modifiee_le }, ['modifiee_le'],
        ).select('id, modifiee_le').maybeSingle()
        setMessage(error
          ? { genre: 'erreur', texte: gesteDuCabinetCoupe(error, 'la part est peut-être modifiée')
            ?? `La part n’est pas modifiée : ${messageErreur(error, 'refus de la base.')}` }
          : data === null
            ? { genre: 'erreur', texte: 'La part n’est pas modifiée : la ligne a changé depuis, ou la base l’a refusé. Elle est relue.' }
            : { genre: 'ok', texte: `La part professionnelle de ${bienEdite.libelle} en ${jugee.ligne.annee} est ${partDite(jugee.fraction)}.` })
        if (!error && data !== null) fermer()
      }
      await relire()
    } finally {
      partEnCours.current = false
      setOccupe(false)
    }
  }

  async function retirer(part: PartProfessionnelleEnBase) {
    if (partEnCours.current) return
    if (lus === null || annee === null || gesteRetenuDeLAnnee(part.annee, anneesValidees, 'retirer') !== null) return
    const bien = lus.biens.find((b) => b.id === part.immobilisation_id) ?? null
    if (!window.confirm(confirmationDuRetrait(bien, part))) return
    partEnCours.current = true
    setOccupe(true)
    setMessage(null)
    try {
      const { data, error } = await retenirLaVersionLue(
        supabase.from('parts_professionnelles_des_biens').delete().eq('id', part.id), { modifiee_le: part.modifiee_le }, ['modifiee_le'],
      ).select('id').maybeSingle()
      const refus = error ?? (data === null ? AUCUNE_LIGNE_RETIREE : null)
      setMessage(refus
        ? { genre: 'erreur', texte: gesteDuCabinetCoupe(refus, 'la part est peut-être retirée')
          ?? `La part n’est pas retirée : ${messageErreur(refus, 'refus de la base.')}` }
        : { genre: 'ok', texte: `${bien?.libelle ?? 'Le bien'} redevient tout professionnel en ${part.annee}.` })
      if (!refus && bienOuvert === part.immobilisation_id) fermer()
      await relire()
    } finally {
      partEnCours.current = false
      setOccupe(false)
    }
  }

  const changer = (champs: Partial<SaisieDeLaPart>) => setSaisie((s) => ({ ...s, ...champs }))

  return (
    <div className="card" aria-label="Part professionnelle des biens à usage mixte" ref={conteneur} style={{ marginTop: 16 }}>
      <h3 style={{ marginTop: 0 }}>Part professionnelle des biens à usage mixte</h3>
      <p className="muted" style={{ margin: '4px 0' }}>
        Un bien inscrit au registre qui sert aussi à titre privé (BOI-BNC-BASE-10-20, § 110) : la dotation reste entière en CH, la part
        personnelle de l’année s’ajoute à la case CC de la 2035. Une année sans part est toute professionnelle.
      </p>
      {annee === null ? (
        <p className="muted" style={{ margin: '4px 0' }}>Choisissez un exercice en tête du registre : une part se dit pour une année.</p>
      ) : lecture === null || lecture.dossierId !== dossierId ? (
        <p className="muted" style={{ margin: '4px 0' }}>Chargement…</p>
      ) : lecture.etat === 'absentes' ? null : lecture.etat === 'illisibles' ? (
        <BandeauLecturePartielle quoi="Les parts professionnelles des biens" accord="lues" motif={lecture.motif}
          consequence="Elles ne se disent, ne se modifient ni ne se retirent d’ici." />
      ) : lus !== null && (
        <>
          {gel !== null && <p className="muted" style={{ margin: '4px 0' }} data-refus-de-la-part="">{gel}</p>}
          {biensDeLAnnee.length === 0 ? (
            <p className="muted" style={{ margin: '4px 0' }}>Aucun bien du registre en {annee}.</p>
          ) : (
            <ul style={{ margin: '4px 0', paddingLeft: 18 }}>
              {biensDeLAnnee.map((b) => {
                const part = partDe(b.id)
                const sortie = lus.sorties.get(b.id) ?? null
                const retenu = refusDuBien(b, annee, sortie, lus.vehiculesAuReel)
                const partage = part === null ? null
                  : partageDeLaDotation(dotationDeLAnneeEnCentimes(b, annee, sortie), { numerateur: part.part_pro_numerateur, denominateur: part.part_pro_denominateur })
                return (
                  <li key={b.id} style={{ marginBottom: 8 }}>
                    <span>{b.libelle} : {part === null ? 'toute professionnelle (aucune part dite)'
                      : `part professionnelle ${partDite({ numerateur: part.part_pro_numerateur, denominateur: part.part_pro_denominateur })}`}</span>
                    {partage !== null && !('refus' in partage) && <p className="muted" style={{ margin: '2px 0' }}>{phraseDeCC(annee, partage)}</p>}
                    {retenu !== null && <p className="muted" style={{ margin: '2px 0' }} data-refus-de-la-part="">{retenu}</p>}
                    {gel === null && retenu === null && bienOuvert !== b.id && (
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button type="button" className="btn btn-secondary btn-sm" disabled={occupe} onClick={() => ouvrir(b.id, part)}>
                          {part === null ? 'Dire une part professionnelle' : 'Modifier'}
                        </button>
                        {part !== null && (
                          <button type="button" className="btn btn-danger btn-sm" disabled={occupe} onClick={() => { void retirer(part) }}>
                            Retirer
                          </button>
                        )}
                      </div>
                    )}
                    {bienOuvert === b.id && jugee !== null && (
                      <div style={{ marginTop: 4 }}>
                        <div className="field-row aligne-bas" style={{ flexWrap: 'wrap' }}>
                          <label className="field" style={{ flex: '1 1 200px' }}>
                            Forme de la part
                            <select style={{ width: '100%', minWidth: 0 }} value={saisie.forme} disabled={occupe}
                              onChange={(e) => changer({ forme: e.target.value as SaisieDeLaPart['forme'] })}>
                              <option value="pourcentage">Un pourcentage</option>
                              <option value="fraction">Une fraction (usage professionnel sur usage total)</option>
                            </select>
                          </label>
                          {saisie.forme === 'pourcentage' ? (
                            <label className="field" style={{ flex: '1 1 200px' }}>
                              Part professionnelle (%)
                              <ChampNombre regles={REGLES_DU_POURCENTAGE_DE_LA_PART} value={saisie.pourcentage} disabled={occupe}
                                onChange={(e) => changer({ pourcentage: e.target.value })} />
                            </label>
                          ) : (
                            <>
                              <label className="field" style={{ flex: '1 1 200px' }}>
                                Usage professionnel
                                <ChampNombre regles={REGLES_D_UN_TERME_DE_LA_FRACTION} value={saisie.numerateur} disabled={occupe}
                                  onChange={(e) => changer({ numerateur: e.target.value })} />
                              </label>
                              <label className="field" style={{ flex: '1 1 200px' }}>
                                Usage total
                                <ChampNombre regles={REGLES_D_UN_TERME_DE_LA_FRACTION} value={saisie.denominateur} disabled={occupe}
                                  onChange={(e) => changer({ denominateur: e.target.value })} />
                              </label>
                            </>
                          )}
                        </div>
                        {jugee.ok
                          ? <p style={{ margin: '4px 0' }} data-ce-que-change-cc="">{jugee.phrase}</p>
                          : <p className={jugee.vide ? 'muted' : 'error-text'} style={{ margin: '4px 0' }} data-refus-de-la-part="">{jugee.refus}</p>}
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <button type="button" className="btn btn-primary btn-sm" disabled={occupe || !jugee.ok} onClick={() => { void enregistrer() }}>
                            {occupe ? 'Enregistrement…' : remplace === null ? 'Enregistrer la part' : 'Enregistrer les changements'}
                          </button>
                          <button type="button" className="btn btn-secondary btn-sm" disabled={occupe} onClick={fermer}>Annuler</button>
                        </div>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
      {message !== null && (message.genre === 'ok'
        ? <p role="status" style={{ margin: '4px 0' }} data-focus-apres-geste="">{message.texte}</p>
        : <p className="error-text" role="alert" data-focus-apres-geste="">{message.texte}</p>)}
    </div>
  )
}
