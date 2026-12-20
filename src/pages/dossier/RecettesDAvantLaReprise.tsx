import { useRef, useState } from 'react'
import ChampNombre from '../../components/ChampNombre'
import { gesteDuCabinetCoupe } from '../../lib/coupureDuReseau'
import { formatMoney } from '../../lib/format'
import { messageErreur } from '../../lib/messageErreur'
import {
  anneesDeLEcran, confirmationDuRetraitDesRecettes, lireLaSaisieDesRecettes, PHRASE_DES_RECETTES_D_AVANT_LA_REPRISE,
  REFUS_SANS_PREMIERE_ANNEE, type AnneeDAvantLaReprise, type LectureDesRecettesDAvantLaReprise,
} from '../../lib/recettesDAvantLaReprise'
import { MONTANT_POSITIF } from '../../lib/saisieDecimale'
import { supabase } from '../../lib/supabase'

// LES RECETTES D'AVANT LA REPRISE, À L'ÉCRAN (SORTIE151-Q1 (A)), montées par l'onglet Immobilisations sous la fiche de la sortie d'un
// bien, le drapeau `RECETTES_D_AVANT_LA_REPRISE_PREVUES` levé seulement. La règle et les mots vivent dans
// lib/recettesDAvantLaReprise.ts ; ici, l'affichage des deux années qui précèdent la première année tenue et les trois gestes —
// enregistrer, corriger, retirer —, chacun sous le verrou `ecritureEnCours`, son refus dit avant le clic aux mots de la base, son
// erreur lue et dite, sa ligne relue (`.select('id').maybeSingle()` : aucune ligne, « changée depuis, ou refusée »), puis la
// relecture de l'onglet avant de relâcher. Une correction ou un retrait ne part que sur la version lue (`modifiee_le`). Une lecture
// partielle de l'onglet (`gestesRetenus`), ou des recettes illisibles, n'offrent aucun geste. Hors du formulaire de la sortie : une
// touche Entrée dans ce champ ne la soumet pas.

interface Props {
  dossierId: string
  /** La lecture des recettes d'avant la reprise, faite avec les conditions de la sortie (jamais `absentes` ici). */
  lecture: Exclude<LectureDesRecettesDAvantLaReprise, { etat: 'absentes' }>
  anneesValidees: readonly number[]
  /** Pourquoi aucun geste n'est offert (une lecture partielle de l'onglet), sinon nul. */
  gestesRetenus: string | null
  /** La relecture de l'onglet, attendue avant de relâcher le verrou. */
  relire: () => Promise<void>
}

const PHRASE_DE_LA_RELECTURE = 'L’onglet est relu.'

export default function RecettesDAvantLaReprise({ dossierId, lecture, anneesValidees, gestesRetenus, relire }: Props) {
  const [saisies, setSaisies] = useState<Record<number, string>>({})
  const [message, setMessage] = useState<string | null>(null)
  const ecritureEnCours = useRef(false)
  const [enCours, setEnCours] = useState(false)

  async function agir(a: AnneeDAvantLaReprise, geste: 'enregistrer' | 'retirer') {
    if (ecritureEnCours.current || gestesRetenus || lecture.etat !== 'lues') return
    const refus = geste === 'retirer' ? a.refusDuRetrait : a.refusDeLaSaisie
    if (refus) return
    const saisie = geste === 'enregistrer' ? lireLaSaisieDesRecettes(saisies[a.annee] ?? '') : null
    if (saisie && saisie.etat === 'refusee') {
      setMessage(saisie.motif)
      return
    }
    if (geste === 'retirer' && (!a.ligne || !window.confirm(confirmationDuRetraitDesRecettes(a.ligne)))) return
    ecritureEnCours.current = true
    setEnCours(true)
    setMessage(null)
    try {
      const centimes = saisie?.etat === 'lue' ? saisie.centimes : null
      const { data, error } = geste === 'retirer' && a.ligne
        ? await supabase.from('recettes_d_avant_la_reprise').delete()
          .eq('id', a.ligne.id).eq('dossier_id', dossierId).eq('modifiee_le', a.ligne.modifiee_le).select('id').maybeSingle()
        : a.ligne
          ? await supabase.from('recettes_d_avant_la_reprise').update({ recettes_centimes: centimes })
            .eq('id', a.ligne.id).eq('dossier_id', dossierId).eq('modifiee_le', a.ligne.modifiee_le).select('id').maybeSingle()
          : await supabase.from('recettes_d_avant_la_reprise').insert({ dossier_id: dossierId, annee: a.annee, recettes_centimes: centimes })
            .select('id').maybeSingle()
      if (error) {
        const coupe = gesteDuCabinetCoupe(error, geste === 'retirer' ? 'les recettes sont peut-être retirées' : 'les recettes sont peut-être enregistrées')
        if (coupe) {
          setMessage(coupe)
          await relire()
        } else {
          setMessage(messageErreur(error, geste === 'retirer' ? 'Les recettes n’ont pas été retirées.' : 'Les recettes n’ont pas été enregistrées.'))
        }
        return
      }
      if (!data) {
        setMessage(`Les recettes de ${a.annee} ont changé depuis leur lecture, ou la base les a refusées : rien n’est écrit. ${PHRASE_DE_LA_RELECTURE}`)
        await relire()
        return
      }
      setSaisies((s) => ({ ...s, [a.annee]: '' }))
      await relire()
    } finally {
      ecritureEnCours.current = false
      setEnCours(false)
    }
  }

  return (
    <section aria-label="Recettes d’avant la reprise" style={{ marginTop: 12 }}>
      <h4 style={{ marginTop: 0 }}>Recettes d’avant la reprise</h4>
      <p className="muted">{PHRASE_DES_RECETTES_D_AVANT_LA_REPRISE}</p>
      {lecture.etat === 'illisibles' ? (
        <p className="muted" data-recettes-illisibles>Les recettes d’avant la reprise ne se lisent pas ({lecture.motif}) : aucun geste n’est offert.</p>
      ) : lecture.premiereAnneeTenue == null ? (
        <p className="muted">{REFUS_SANS_PREMIERE_ANNEE}</p>
      ) : (
        anneesDeLEcran(lecture, anneesValidees).map((a) => (
          <div key={a.annee} className="field-row aligne-bas" data-annee-d-avant-la-reprise={a.annee}>
            <label className="field">
              {a.ligne ? `Recettes de ${a.annee} : ${formatMoney(a.ligne.recettes_centimes / 100)}` : `Recettes de ${a.annee} : non dites`}
              {!gestesRetenus && !a.refusDeLaSaisie && (
                <ChampNombre regles={MONTANT_POSITIF} value={saisies[a.annee] ?? ''} placeholder="Case AD de la 2035 déposée"
                  aria-label={`Recettes de ${a.annee} (€)`}
                  onChange={(e) => { const v = e.target.value; setSaisies((s) => ({ ...s, [a.annee]: v })) }} />
              )}
            </label>
            {!gestesRetenus && !a.refusDeLaSaisie && (
              <button type="button" className="btn btn-primary btn-sm" disabled={enCours} onClick={() => agir(a, 'enregistrer')}>
                {a.ligne ? 'Corriger' : 'Enregistrer'}
              </button>
            )}
            {!gestesRetenus && a.ligne && !a.refusDuRetrait && (
              <button type="button" className="btn btn-outline btn-sm" disabled={enCours} onClick={() => agir(a, 'retirer')}>Retirer</button>
            )}
            {a.refusDeLaSaisie && <p className="muted">{a.refusDeLaSaisie}</p>}
          </div>
        ))
      )}
      {gestesRetenus && <p className="muted">{gestesRetenus}</p>}
      {message && <p className="error-text" role="alert">{message}</p>}
    </section>
  )
}
