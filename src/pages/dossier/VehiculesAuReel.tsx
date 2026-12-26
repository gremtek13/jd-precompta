import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import ChampNombre from '../../components/ChampNombre'
import { messageErreur } from '../../lib/messageErreur'
import { gesteDuCabinetCoupe } from '../../lib/coupureDuReseau'
import { formatDate } from '../../lib/format'
import { useDerniereLecture } from '../../lib/derniereLecture'
import { useFocusApresGeste } from '../../lib/focusApresGeste'
import { AUCUNE_LIGNE_RETIREE, retenirLaVersionLue } from '../../lib/versionLue'
import { useAnnee } from '../../context/AnneeContext'
import { useExercicesValides } from '../../context/ExercicesValidesContext'
import { lireLesVehiculesAuReel, type LectureDeLaSectionDesVehicules } from '../../lib/vehiculesAuReelLecture'
import {
  calculDeLaLigne, confirmationDeLaPose, confirmationDuRetrait, designation, gesteRetenu, jugerLaSaisie, libelleDesLoyers, PHRASE_DU_LIBELLE,
  phraseDesLoyers, REGLES_D_UN_MONTANT_DU_VEHICULE, SAISIE_VIERGE, saisieDeLaLigne, type SaisieDuVehicule, type VehiculeAuReelEnBase,
} from '../../lib/vehiculesAuReelVue'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'

// LE VÉHICULE AUX FRAIS RÉELS, DANS LA CARTE VÉHICULES (conception 65, § 8, point 3), côté cabinet. Montée par VehiculesCard, sous
// `VEHICULES_AU_REEL_PREVUS` seulement (baissé : la migration n'est pas appliquée ; ce composant reçoit le drapeau et, baissé, ne
// rend ni ne lit rien). Une ligne par véhicule et par année — un bien du registre ou un véhicule loué — pour l'exercice partagé
// (`useAnnee()`), jamais un autre. La règle et les mots vivent dans lib/vehiculesAuReelVue.ts ; ici, l'affichage et trois gestes —
// poser, modifier (la version lue retenue, `modifiee_le`), retirer —, chacun sous le verrou `vehiculeEnCours` posé avant le `try`
// et relâché après la relecture, son erreur lue et dite. Une année figée, tenue au barème, ou dont le cadre 7 n'est pas lu en
// entier le dit et n'offre aucun geste ; une lecture ratée non plus. Ce que chaque véhicule réintègre entre en CC de la 2035.

// Une liste déroulante prend la largeur de sa plus longue option (« Ordinateur portable (acquis le 18/06/2026) », « Hors du plafond
// (utilitaire, taxi, ambulance…) ») : à 390 px, chaque champ de la rangée sortait de la carte de 17 px (banc, 04/12/2026, le drapeau
// levé). Une largeur en pourcentage la rend compressible : le champ se règle sur la rangée, l'option se lit à l'ouverture.
const SELECT_COMPRESSIBLE = { width: '100%', minWidth: 0 } as const
// Et chaque champ de la rangée part d'une base de 200 px (relecture au navigateur du 18/12/2026) : à `flex: 1`, la base nulle, les champs
// au long libellé (« Part professionnelle : kilomètres ou % ») prenaient la rangée et les listes compressibles tombaient à une lettre
// (« V▾ », « N▾ ») ; à 200 px, la rangée passe à la ligne avant. Le téléphone, en colonne, remet la base à `auto` (index.css).
const CHAMP_DE_LA_RANGEE = { flex: '1 1 200px' } as const

interface Props {
  dossierId: string
  /** Le drapeau de la migration (`VEHICULES_AU_REEL_PREVUS`), que la carte passe : baissé, rien ne se lit ni ne s'affiche. */
  prevus: boolean
  /** Le cadre 7 de l'exercice porte des kilomètres (lu par la carte) ; nul quand il n'est pas lu en entier. */
  auBareme: boolean | null
  /** Ce que la carte apprend de l'exercice (relecture adverse du 12/12/2026) : un véhicule y est aux frais réels (vrai), aucun
   *  (faux), ou on ne sait pas (nul : lecture en cours ou ratée, aucun exercice choisi). Vrai, la base refuse au cadre 7 tout
   *  kilomètre de l'année (`garder_bareme_hors_des_vehicules_au_reel`) : la carte le dit avant la saisie. */
  surLAnneeAuReel: (auReel: boolean | null) => void
}

export default function VehiculesAuReel(props: Props) {
  const { annee } = useAnnee()
  // Clée par dossier et par année : une saisie en cours ne suit pas l'exercice qui change, elle repart vierge.
  return props.prevus ? <SectionDuReel key={`${props.dossierId}:${String(annee)}`} {...props} /> : null
}

function SectionDuReel({ dossierId, auBareme, surLAnneeAuReel }: Props) {
  const { annee } = useAnnee()
  const { anneesValidees } = useExercicesValides()
  const [lecture, setLecture] = useState<LectureDeLaSectionDesVehicules | null>(null)
  const [saisie, setSaisie] = useState<SaisieDuVehicule>(SAISIE_VIERGE)
  const [remplaceId, setRemplaceId] = useState<string | null>(null)
  const [message, setMessage] = useState<{ genre: 'ok' | 'erreur'; texte: string } | null>(null)
  const vehiculeEnCours = useRef(false)
  const [occupe, setOccupe] = useState(false)
  const commencer = useDerniereLecture()
  const conteneur = useFocusApresGeste<HTMLDivElement>(occupe)

  useEffect(() => {
    const courante = commencer()
    void lireLesVehiculesAuReel(dossierId).then((l) => { if (courante()) setLecture(l) })
  }, [commencer, dossierId])

  async function relire() {
    const courante = commencer()
    const lue = await lireLesVehiculesAuReel(dossierId)
    if (courante()) setLecture(lue)
  }

  const exercice = typeof annee === 'number' ? annee : null
  const lus = lecture !== null && lecture.dossierId === dossierId && lecture.etat === 'lus' ? lecture : null
  const remplace = lus?.lignes.find((l) => l.id === remplaceId) ?? null
  const contexte = lus === null || exercice === null ? null : {
    dossierId, annee: exercice, anneesValidees, auBareme, biens: lus.biens, lignes: lus.lignes, remplace,
  }
  const retenu = contexte === null ? null : gesteRetenu(contexte)
  const jugee = contexte === null || retenu !== null ? null : jugerLaSaisie(saisie, contexte)
  const lignesDeLAnnee = lus === null ? [] : lus.lignes.filter((l) => l.annee === exercice)
  const changer = (champs: Partial<SaisieDuVehicule>) => setSaisie((s) => ({ ...s, ...champs }))
  // Lue en entier seulement : une lecture en cours ou ratée ne dit rien à la carte, qui laisse la base juger.
  const auReel = lus === null || exercice === null ? null : lignesDeLAnnee.length > 0
  useEffect(() => { surLAnneeAuReel(auReel) }, [auReel, surLAnneeAuReel])

  async function enregistrer() {
    if (vehiculeEnCours.current) return
    if (jugee === null || !jugee.ok) return
    const remplacee = remplace
    if (!window.confirm(confirmationDeLaPose(jugee, remplacee !== null))) return
    vehiculeEnCours.current = true
    setOccupe(true)
    setMessage(null)
    try {
      if (remplacee === null) {
        const { error } = await supabase.from('vehicules_au_reel').insert(jugee.ligne)
        setMessage(error
          ? { genre: 'erreur', texte: gesteDuCabinetCoupe(error, 'le véhicule est peut-être posé')
            ?? `Le véhicule n’est pas posé : ${messageErreur(error, 'refus de la base.')}` }
          : { genre: 'ok', texte: `${jugee.designation} est aux frais réels pour ${jugee.ligne.annee}.` })
        if (!error) setSaisie(SAISIE_VIERGE)
      } else {
        // Ni le dossier, ni l'année, ni le bien ne changent (la garde) : la modification ne réécrit que le reste.
        const l = jugee.ligne
        const champs = {
          libelle: l.libelle, genre: l.genre, norme_co2: l.norme_co2, co2: l.co2, premiere_mise_en_circulation: l.premiere_mise_en_circulation,
          part_pro_numerateur: l.part_pro_numerateur, part_pro_denominateur: l.part_pro_denominateur,
          loyer_non_deductible: l.loyer_non_deductible, loyers_de_l_annee: l.loyers_de_l_annee, location_debut: l.location_debut,
          location_fin: l.location_fin,
        }
        const { data, error } = await retenirLaVersionLue(
          supabase.from('vehicules_au_reel').update(champs).eq('id', remplacee.id), remplacee, ['modifiee_le'],
        ).select('id, modifiee_le').maybeSingle()
        setMessage(error
          ? { genre: 'erreur', texte: gesteDuCabinetCoupe(error, 'le véhicule est peut-être modifié')
            ?? `Le véhicule n’est pas modifié : ${messageErreur(error, 'refus de la base.')}` }
          : data === null
            ? { genre: 'erreur', texte: 'Le véhicule n’est pas modifié : la ligne a changé depuis, ou la base l’a refusé. Elle est relue.' }
            : { genre: 'ok', texte: `${jugee.designation} est modifié pour ${jugee.ligne.annee}.` })
        if (!error && data !== null) { setSaisie(SAISIE_VIERGE); setRemplaceId(null) }
      }
      await relire()
    } finally {
      vehiculeEnCours.current = false
      setOccupe(false)
    }
  }

  async function retirer(ligne: VehiculeAuReelEnBase) {
    if (vehiculeEnCours.current) return
    if (lus === null || retenu !== null) return
    if (!window.confirm(confirmationDuRetrait(ligne, lus.biens))) return
    vehiculeEnCours.current = true
    setOccupe(true)
    setMessage(null)
    try {
      const { data, error } = await retenirLaVersionLue(
        supabase.from('vehicules_au_reel').delete().eq('id', ligne.id), ligne, ['modifiee_le'],
      ).select('id').maybeSingle()
      const refus = error ?? (data === null ? AUCUNE_LIGNE_RETIREE : null)
      setMessage(refus
        ? { genre: 'erreur', texte: gesteDuCabinetCoupe(refus, 'le véhicule est peut-être retiré')
          ?? `Le véhicule n’est pas retiré : ${messageErreur(refus, 'refus de la base.')}` }
        : { genre: 'ok', texte: `${designation(ligne.immobilisation_id, ligne.libelle, lus.biens)} n’est plus aux frais réels pour ${ligne.annee}.` })
      if (!refus && remplaceId === ligne.id) { setSaisie(SAISIE_VIERGE); setRemplaceId(null) }
      await relire()
    } finally {
      vehiculeEnCours.current = false
      setOccupe(false)
    }
  }

  return (
    <div className="field" aria-label="Véhicules aux frais réels" ref={conteneur} style={{ marginTop: 16 }}>
      <strong>Véhicules aux frais réels (plafond de l’art. 39, 4 du CGI)</strong>
      {exercice === null ? (
        <p className="muted" style={{ margin: '4px 0' }}>Choisissez un exercice en tête du dossier : un véhicule passe aux frais réels pour une année.</p>
      ) : lecture === null || lecture.dossierId !== dossierId ? (
        <p className="muted" style={{ margin: '4px 0' }}>Chargement…</p>
      ) : lecture.etat === 'absents' ? null : lecture.etat === 'illisibles' ? (
        <BandeauLecturePartielle quoi="Les véhicules aux frais réels" accord="lus" motif={lecture.motif}
          consequence="Ils ne se disent, ne se posent, ne se modifient ni ne se retirent d’ici." />
      ) : lus !== null && (
        <>
          {lignesDeLAnnee.length === 0 ? (
            <p className="muted" style={{ margin: '4px 0' }}>Aucun véhicule aux frais réels en {exercice}.</p>
          ) : (
            <ul style={{ margin: '4px 0', paddingLeft: 18 }}>
              {lignesDeLAnnee.map((l) => {
                const calcul = calculDeLaLigne(l, lus.biens, l.immobilisation_id === null ? null : lus.sorties.get(l.immobilisation_id) ?? null)
                return (
                  <li key={l.id} style={{ marginBottom: 8 }}>
                    <span>{designation(l.immobilisation_id, l.libelle, lus.biens)}, part professionnelle{' '}
                      {l.part_pro_denominateur === 100 ? `${l.part_pro_numerateur} %` : `${l.part_pro_numerateur} / ${l.part_pro_denominateur}`}</span>
                    {calcul.phrases.map((p) => <p key={p} className="muted" style={{ margin: '2px 0' }}>{p}</p>)}
                    {retenu === null && (
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button type="button" className="btn btn-secondary btn-sm" disabled={occupe}
                          onClick={() => { setRemplaceId(l.id); setSaisie(saisieDeLaLigne(l)); setMessage(null) }}>
                          Modifier
                        </button>
                        <button type="button" className="btn btn-danger btn-sm" disabled={occupe} onClick={() => { void retirer(l) }}>
                          Retirer
                        </button>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
          {/* La phrase d'avant VEH2035 (« rien n'entre encore dans la 2035 ») survivait au branchement : elle démentait la case CC que
              Clôture calcule (banc du 18/12/2026). */}
          <p className="muted" style={{ margin: '4px 0' }}>
            Ce que chaque véhicule réintègre s’ajoute à la case CC de la 2035 (« Divers à réintégrer ») ; la dotation entière reste en CH.
          </p>

          {retenu !== null ? (
            <p className="muted" style={{ margin: '4px 0' }} data-refus-du-reel="">{retenu}</p>
          ) : jugee !== null && (
            <>
              <p style={{ margin: '8px 0 4px' }}>{remplace === null ? 'Ajouter un véhicule aux frais réels' : `Modifier ${designation(remplace.immobilisation_id, remplace.libelle, lus.biens)}`}</p>
              <div className="field-row aligne-bas" style={{ flexWrap: 'wrap' }}>
                <label className="field" style={CHAMP_DE_LA_RANGEE}>
                  Véhicule
                  <select style={SELECT_COMPRESSIBLE} value={saisie.sorte} disabled={occupe || remplace !== null}
                    onChange={(e) => changer({ sorte: e.target.value as SaisieDuVehicule['sorte'] })}>
                    <option value="bien">Un bien du registre</option>
                    <option value="location">Un véhicule loué (LLD, crédit-bail)</option>
                  </select>
                </label>
                {saisie.sorte === 'bien' ? (
                  <label className="field" style={CHAMP_DE_LA_RANGEE}>
                    Bien du registre
                    <select style={SELECT_COMPRESSIBLE} value={saisie.immobilisationId} disabled={occupe || remplace !== null}
                      onChange={(e) => changer({ immobilisationId: e.target.value })}>
                      <option value="">—</option>
                      {lus.biens.map((b) => <option key={b.id} value={b.id}>{b.libelle} (acquis le {formatDate(b.date_acquisition)})</option>)}
                    </select>
                  </label>
                ) : (
                  <label className="field" style={CHAMP_DE_LA_RANGEE}>
                    Libellé de la location
                    <input value={saisie.libelle} disabled={occupe} maxLength={80} onChange={(e) => changer({ libelle: e.target.value })} />
                    <span className="muted">{PHRASE_DU_LIBELLE}</span>
                  </label>
                )}
                <label className="field" style={CHAMP_DE_LA_RANGEE}>
                  Genre fiscal
                  <select style={SELECT_COMPRESSIBLE} value={saisie.genre} disabled={occupe} onChange={(e) => changer({ genre: e.target.value as SaisieDuVehicule['genre'] })}>
                    <option value="voiture_particuliere">Voiture particulière (plafonnée)</option>
                    <option value="hors_du_plafond">Hors du plafond (utilitaire, taxi, ambulance…)</option>
                  </select>
                </label>
                <label className="field" style={CHAMP_DE_LA_RANGEE}>
                  Première mise en circulation
                  <input type="date" value={saisie.premiereMiseEnCirculation} disabled={occupe}
                    onChange={(e) => changer({ premiereMiseEnCirculation: e.target.value })} />
                </label>
                <label className="field" style={CHAMP_DE_LA_RANGEE}>
                  Norme du CO2
                  <select style={SELECT_COMPRESSIBLE} value={saisie.norme} disabled={occupe} onChange={(e) => changer({ norme: e.target.value as SaisieDuVehicule['norme'] })}>
                    <option value="">Non dite</option>
                    <option value="wltp">WLTP</option>
                    <option value="nedc">Ancienne (NEDC)</option>
                  </select>
                </label>
                <label className="field" style={CHAMP_DE_LA_RANGEE}>
                  CO2 (g/km)
                  <input inputMode="numeric" value={saisie.co2} disabled={occupe} onChange={(e) => changer({ co2: e.target.value })} />
                </label>
                <label className="field" style={CHAMP_DE_LA_RANGEE}>
                  Part professionnelle : kilomètres ou %
                  <input inputMode="numeric" value={saisie.partNumerateur} disabled={occupe} onChange={(e) => changer({ partNumerateur: e.target.value })} />
                </label>
                <label className="field" style={CHAMP_DE_LA_RANGEE}>
                  sur (kilomètres de l’année, ou 100)
                  <input inputMode="numeric" value={saisie.partDenominateur} disabled={occupe} onChange={(e) => changer({ partDenominateur: e.target.value })} />
                </label>
                {saisie.sorte === 'location' && (
                  <>
                    <label className="field" style={CHAMP_DE_LA_RANGEE}>
                      Début de la location
                      <input type="date" value={saisie.locationDebut} disabled={occupe} onChange={(e) => changer({ locationDebut: e.target.value })} />
                    </label>
                    <label className="field" style={CHAMP_DE_LA_RANGEE}>
                      Fin de la location (vide : en cours)
                      <input type="date" value={saisie.locationFin} disabled={occupe} onChange={(e) => changer({ locationFin: e.target.value })} />
                    </label>
                    <label className="field" style={CHAMP_DE_LA_RANGEE}>
                      Part annuelle du loyer non déductible (€, communiquée par le bailleur)
                      <ChampNombre regles={REGLES_D_UN_MONTANT_DU_VEHICULE} value={saisie.loyerNonDeductible} disabled={occupe}
                        onChange={(e) => changer({ loyerNonDeductible: e.target.value })} />
                    </label>
                    <label className="field" style={CHAMP_DE_LA_RANGEE}>
                      {libelleDesLoyers(saisie.genre)}
                      <ChampNombre regles={REGLES_D_UN_MONTANT_DU_VEHICULE} value={saisie.loyersDeLAnnee} disabled={occupe}
                        onChange={(e) => changer({ loyersDeLAnnee: e.target.value })} />
                      <span className="muted">{phraseDesLoyers(saisie.genre)}</span>
                    </label>
                  </>
                )}
              </div>
              {!jugee.ok && (
                <p className={jugee.vide ? 'muted' : 'error-text'} style={{ margin: '4px 0' }} data-refus-du-reel="">{jugee.refus}</p>
              )}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-primary btn-sm" disabled={occupe || !jugee.ok} onClick={() => { void enregistrer() }}>
                  {occupe ? 'Enregistrement…' : remplace === null ? 'Poser aux frais réels' : 'Enregistrer les changements'}
                </button>
                {remplace !== null && (
                  <button type="button" className="btn btn-secondary btn-sm" disabled={occupe}
                    onClick={() => { setRemplaceId(null); setSaisie(SAISIE_VIERGE); setMessage(null) }}>
                    Annuler
                  </button>
                )}
              </div>
            </>
          )}
          {message !== null && (message.genre === 'ok'
            ? <p role="status" style={{ margin: '4px 0' }} data-focus-apres-geste="">{message.texte}</p>
            : <p className="error-text" role="alert" data-focus-apres-geste="">{message.texte}</p>)}
        </>
      )}
    </div>
  )
}
