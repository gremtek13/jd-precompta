import { useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { messageErreur } from '../../lib/messageErreur'
import { aujourdHuiAParis } from '../../lib/format'
import { phraseDeLaPremiereAnnee, type ExercicesClosOuValides } from '../../lib/phraseDeLaPremiereAnnee'
import { PREMIERE_ANNEE_PRECEDENTE_EN_JANVIER_PREVUE } from '../../lib/premiereAnneeEnJanvierDrapeau'
import { estUneCoupureDuReseau } from '../../lib/coupureDuReseau'
import { retenirLaVersionLue } from '../../lib/versionLue'
import { COLONNE_DE_VERSION, colonnesRetenues, versionRendue } from '../../lib/versionTenueParLaBase'
import {
  PREMIERE_ANNEE_MAXIMALE, PREMIERE_ANNEE_MINIMALE, lireLaSaisieDeLaPremiereAnnee,
} from '../../lib/premiereAnneeTenue'

// LA PREMIÈRE ANNÉE QUE LE CABINET TIENT POUR CE DOSSIER (NEUF3-Q3 (A), décision du cabinet du 03/12/2026 ; lib/premiereAnneeTenue.ts).
//
// Un exercice antérieur à cette année n'est plus réclamé à la Vue d'ensemble ni au tableau de bord : un dossier ouvert en décembre
// 2026, tenu depuis 2026, n'a jamais eu de 2025 à clôturer, et lui en réclamer les douze relevés était du bruit. Laissée vide, la
// colonne dit « non dite » et tout se réclame comme avant. L'exercice en cours ne se réclame pas non plus s'il la précède (CABNEUF-Q5).
//
// L'ÉCRITURE : le cabinet du dossier seul (`dossiers_update`) ; la saisie se juge AVANT le clic, aux mots de la borne que la base
// redit (`dossiers_premiere_annee_tenue_bornee`, 2000 à 2100), et « Enregistrer » se grise sous un refus. La version du dossier lu se
// retient (VERS-Q2) : une année changée depuis, d'un autre onglet, n'est plus écrasée sans un mot, et la ligne rendue porte la
// nouvelle version, que la page garde. Aucune ligne rendue : changée depuis, ou refusée ; le dossier se relit.
//
// CE QUE LA CARTE DIT : les écrans du CLIENT (« Mes pièces », l'accueil) suivent la même année (NEUF3Q3-Q1 (A)) — ils lisent la
// colonne avec la ligne du dossier, et la phrase le dit.

interface Props {
  dossierId: string
  /** La première année tenue telle que la page l'a lue : nulle quand le cabinet ne l'a pas dite. Jamais `undefined` : la carte ne
   *  se monte pas quand la lecture du dossier ne portait pas la colonne. */
  premiereAnnee: number | null
  /** La version du dossier lu (`updated_at`, tenue par la base, VERS-Q1), que l'enregistrement retient (VERS-Q2). Sans valeur par défaut. */
  versionDuDossier: string
  /** Ce que la base a écrit, sa version comprise (VERS-Q2) : la page le prend tel quel. */
  onPremiereAnneeUpdated: (modification: { premiere_annee_tenue: number | null; updated_at?: string }) => void
  /** Relit la ligne du dossier, quand l'enregistrement n'a rien écrit : changée depuis, ou refusée. */
  onDossierARelire: () => void
  /** Les exercices clos et les exercices validés, à part : la phrase sous le champ ne réclame pas l'exercice précédent clos, et dit
   *  que le client réclame encore celui qui n'est que validé (an-exercice-propose#1, jourb-2#1). Sans valeur par défaut : une liste
   *  illisible se passe vide, du côté qui réclame. */
  exercicesClosOuValides: ExercicesClosOuValides
}

const NON_ENREGISTREE = 'La première année tenue n’a pas été enregistrée : le dossier a changé depuis sa lecture, ou la base ne l’a pas laissé écrire. Il est relu : recommencez.'

export default function PremiereAnneeTenueCard({
  dossierId, premiereAnnee, versionDuDossier, onPremiereAnneeUpdated, onDossierARelire, exercicesClosOuValides,
}: Props) {
  const [edition, setEdition] = useState(false)
  const [saisie, setSaisie] = useState(premiereAnnee === null ? '' : String(premiereAnnee))
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  // Verrou d'exécution : un `useRef`, posé AVANT le `try` et relâché dans le `finally` (voir CLAUDE.md).
  const ecriture = useRef(false)

  // Ce que « Enregistrer » écrirait, jugé sur la saisie TELLE QU'ELLE PART : le refus se dit avant le clic.
  const lecture = lireLaSaisieDeLaPremiereAnnee(saisie)
  const prevue = lecture.etat === 'dite' ? lecture.annee : null
  const modifiee = lecture.etat !== 'refusee' && prevue !== premiereAnnee
  const refus = lecture.etat === 'refusee' ? lecture.motif : null

  function ouvrir() {
    setSaisie(premiereAnnee === null ? '' : String(premiereAnnee))
    setErreur(null)
    setEdition(true)
  }

  function annuler() {
    setSaisie(premiereAnnee === null ? '' : String(premiereAnnee))
    setErreur(null)
    setEdition(false)
  }

  async function enregistrer() {
    if (lecture.etat === 'refusee' || !modifiee) return
    // Posé avant le `try` : dedans, le `return` du deuxième clic sortirait par le `finally` et relâcherait le verrou du premier.
    if (ecriture.current) return
    ecriture.current = true
    setEnCours(true)
    setErreur(null)
    try {
      const { data, error } = await retenirLaVersionLue(
        supabase.from('dossiers').update({ premiere_annee_tenue: prevue }).eq('id', dossierId),
        { updated_at: versionDuDossier }, colonnesRetenues('dossiers', []),
      ).select(`premiere_annee_tenue, ${COLONNE_DE_VERSION}`).maybeSingle()
      if (error) {
        setErreur(messageErreur(error, 'La première année tenue n’a pas pu être enregistrée.'))
        // Sans réponse revenue (relecture adverse du 12/12/2026), la base a pu écrire, et changer la version du dossier : la page le
        // relit — sinon elle garde l'année d'avant, et l'essai suivant partirait d'une version remplacée.
        if (estUneCoupureDuReseau(error)) onDossierARelire()
        return
      }
      if (!data) {
        setErreur(NON_ENREGISTREE)
        onDossierARelire()
        return
      }
      // La ligne rendue, sa version comprise : la page la prend telle quelle.
      onPremiereAnneeUpdated(data as { premiere_annee_tenue: number | null; updated_at?: string })
      // Écrite, mais sans sa version rendue : le dossier se relit, plutôt que de garder une version que la base a remplacée.
      if (versionRendue(data) === null) onDossierARelire()
      setEdition(false)
    } catch (err) {
      setErreur(messageErreur(err, 'La première année tenue n’a pas pu être enregistrée.'))
      // Même remède que la réponse perdue rendue en erreur, plus haut : la base a pu écrire.
      if (estUneCoupureDuReseau(err)) onDossierARelire()
    } finally {
      ecriture.current = false
      setEnCours(false)
    }
  }

  return (
    <div className="card" style={{ maxWidth: 640, marginBottom: 20 }}>
      <h3 style={{ marginTop: 0 }}>Première année tenue</h3>
      {!edition ? (
        <>
          <p style={{ margin: 0 }}>
            {premiereAnnee === null
              ? <strong>Non dite</strong>
              : <>Tenu depuis <strong>{premiereAnnee}</strong></>}
          </p>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            {premiereAnnee === null
              ? 'Tant qu’elle n’est pas dite, la Vue d’ensemble, le tableau de bord, « Mes pièces » et l’accueil de votre client réclament l’exercice précédent comme avant : ses relevés, ses cotisations, ses pièces.'
              : `La Vue d’ensemble, le tableau de bord, « Mes pièces » et l’accueil de votre client ne réclament plus rien d’avant ${premiereAnnee}, l’exercice en cours compris.`}
          </p>
          <button type="button" className="btn btn-outline btn-sm" style={{ marginTop: 10 }} onClick={ouvrir}>
            {premiereAnnee === null ? 'Dire la première année tenue' : 'Changer l’année'}
          </button>
        </>
      ) : (
        <>
          <p className="muted" style={{ marginTop: 0 }}>
            L’année depuis laquelle vous tenez ce dossier. Un exercice antérieur n’est plus réclamé à la Vue d’ensemble ni au tableau de
            bord, l’exercice en cours compris s’il la précède. Laissée vide, elle redevient « non dite » : tout se réclame comme avant.
          </p>
          <div className="field">
            <label htmlFor="premiereAnneeTenue">Première année tenue</label>
            <input
              id="premiereAnneeTenue" type="text" inputMode="numeric" maxLength={4} autoComplete="off" value={saisie} disabled={enCours}
              placeholder={`${PREMIERE_ANNEE_MINIMALE} à ${PREMIERE_ANNEE_MAXIMALE}`}
              onChange={(e) => { setSaisie(e.target.value); setErreur(null) }}
              aria-invalid={refus !== null}
            />
          </div>
          {lecture.etat === 'dite' && <p className="muted" id="premiere-annee-reclamee" style={{ fontSize: '0.82rem' }}>{phraseDeLaPremiereAnnee(lecture.annee, aujourdHuiAParis(), PREMIERE_ANNEE_PRECEDENTE_EN_JANVIER_PREVUE, exercicesClosOuValides)}</p>}
          {refus && <p className="error-text">{refus}</p>}
          {erreur && <p className="error-text">{erreur}</p>}
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary btn-sm" disabled={!modifiee || enCours} onClick={enregistrer}>
              {enCours ? 'Enregistrement…' : 'Enregistrer'}
            </button>
            <button type="button" className="btn btn-outline btn-sm" disabled={enCours} onClick={annuler}>Annuler</button>
          </div>
        </>
      )}
      {!edition && erreur && <p className="error-text">{erreur}</p>}
    </div>
  )
}
