import { useEffect, useRef, useState } from 'react'
import ChampNombre from '../../components/ChampNombre'
import { supabase } from '../../lib/supabase'
import { REGLES_D_UN_MONTANT_DE_SORTIE } from '../../lib/sortieDImmobilisationVue'
import { messageErreur } from '../../lib/messageErreur'
import { gesteDuCabinetCoupe } from '../../lib/coupureDuReseau'
import { formatMoney } from '../../lib/format'
import { useDerniereLecture } from '../../lib/derniereLecture'
import { useFocusApresGeste } from '../../lib/focusApresGeste'
import { AUCUNE_LIGNE_RETIREE, retenirLaVersionLue } from '../../lib/versionLue'
import { useExercicesValides } from '../../context/ExercicesValidesContext'
import { lireLesDeductionsDuMedecin, type LectureDesDeductionsDuMedecin } from '../../lib/deductionsDuMedecinLecture'
import {
  calculDeLaLigne, CATEGORIES_OFFERTES, confirmationDeLaPose, confirmationDuRetrait, gesteRetenu, jugerLaSaisie,
  LIBELLES_DES_CATEGORIES, LIBELLES_DES_DEPOTS, LIBELLES_DES_SECTEURS, phraseDeLOption, retraitRetenu, SAISIE_VIERGE,
  saisieDeLaLigne, sectionOfferte, type SaisieDesDeductions,
} from '../../lib/deductionsDuMedecinVue'
import { VALEURS_DES_DEDUCTIONS_DU_MEDECIN } from '../../lib/deductionsDuMedecinEnBase'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'
import {
  ecartsAuVoletSocial, phraseDeLaProposition, propositionDuVoletSocial, saisieAvecLaProposition,
} from '../../lib/deductionsDuVoletSocial'
import { CATEGORIES_COUVERTES_PREVUES } from '../../lib/categoriesCouvertesEnBase'
import CategoriesCouvertes from './CategoriesCouvertes'

// LES DÉDUCTIONS DU MÉDECIN CONVENTIONNÉ, DANS L'ONGLET CLÔTURE (conception 67, § 9), côté cabinet. Montée par ClotureTab pour
// chaque exercice affiché, sous `DEDUCTIONS_DU_MEDECIN_PREVUES` seulement (baissé : la migration n'est pas appliquée ; ce composant
// reçoit le drapeau et, baissé, ne rend ni ne lit rien). Une ligne par dossier et par exercice : le cabinet y dit le secteur, la
// catégorie du barème du groupe III, l'option des 2 %, les honoraires conventionnels et le dépôt de la 2035 ; la section montre ce
// que le module calcule (DG, DH en montant ; DF sur ses conditions). La règle et les mots vivent dans lib/deductionsDuMedecinVue.ts ;
// ici, l'affichage et trois gestes — dire, modifier (la version lue retenue, `modifiee_le`), retirer —, chacun sous le verrou
// `deductionsEnCours` posé avant le `try` et relâché après la relecture, son erreur lue et dite. Une année figée le dit et n'offre
// aucun geste ; une lecture ratée non plus. Rien de ce qui se dit ici n'entre encore dans la 2035 (MEDS4).
// Le volet social de l'année (MEDS2-Q1 (A)) PROPOSE le secteur et les honoraires conventionnels : « Reprendre du volet social »
// remplit la saisie, jamais n'écrit ; une valeur gardée qui s'en écarte se dit en attention (lib/deductionsDuVoletSocial.ts). La
// marque « couvert par les 2 % » des catégories (MEDS3) se monte au bas de la section, sous son propre drapeau.

interface Props {
  dossierId: string
  annee: number
  /** Le drapeau de la migration (`DEDUCTIONS_DU_MEDECIN_PREVUES`), que l'onglet passe : baissé, rien ne se lit ni ne s'affiche. */
  prevues: boolean
}

export default function DeductionsDuMedecin(props: Props) {
  // Clée par dossier et par année : une saisie en cours ne suit pas un autre dossier ni une autre année, elle repart vierge.
  return props.prevues ? <SectionDesDeductions key={`${props.dossierId}:${props.annee}`} {...props} /> : null
}

function SectionDesDeductions({ dossierId, annee }: Props) {
  const { anneesValidees } = useExercicesValides()
  const [lecture, setLecture] = useState<LectureDesDeductionsDuMedecin | null>(null)
  const [saisie, setSaisie] = useState<SaisieDesDeductions>(SAISIE_VIERGE)
  const [enModification, setEnModification] = useState(false)
  const [message, setMessage] = useState<{ genre: 'ok' | 'erreur'; texte: string } | null>(null)
  const deductionsEnCours = useRef(false)
  const [occupe, setOccupe] = useState(false)
  const commencer = useDerniereLecture()
  const conteneur = useFocusApresGeste<HTMLDivElement>(occupe)

  useEffect(() => {
    const courante = commencer()
    void lireLesDeductionsDuMedecin(dossierId).then((l) => { if (courante()) setLecture(l) })
  }, [commencer, dossierId])

  async function relire() {
    const courante = commencer()
    const lue = await lireLesDeductionsDuMedecin(dossierId)
    if (courante()) setLecture(lue)
  }

  const lues = lecture !== null && lecture.dossierId === dossierId && lecture.etat === 'lues' ? lecture : null
  const ligne = lues?.lignes.find((l) => l.annee === annee) ?? null
  const section = lues === null ? null : sectionOfferte(lues.codeNaf, lues.lignes.length > 0)
  const retenu = lues === null ? null : gesteRetenu({ annee, anneesValidees }, ligne !== null)
  const formulaireOuvert = retenu === null && (ligne === null || enModification)
  const jugee = lues === null || !formulaireOuvert ? null
    : jugerLaSaisie(saisie, { dossierId, annee, anneesValidees, lignes: lues.lignes, remplace: enModification ? ligne : null })
  const changer = (champs: Partial<SaisieDesDeductions>) => setSaisie((s) => ({ ...s, ...champs }))

  async function enregistrer() {
    if (deductionsEnCours.current) return
    if (jugee === null || !jugee.ok) return
    const remplacee = enModification ? ligne : null
    if (!window.confirm(confirmationDeLaPose(jugee, remplacee))) return
    deductionsEnCours.current = true
    setOccupe(true)
    setMessage(null)
    try {
      if (remplacee === null) {
        // Ni la date de l'option, ni l'auteur, ni la création : la base les tient (MEDS2-Q4).
        const { error } = await supabase.from('deductions_du_medecin').insert(jugee.ligne)
        setMessage(error
          ? { genre: 'erreur', texte: gesteDuCabinetCoupe(error, 'les données sont peut-être enregistrées', 'les déductions du médecin')
            ?? `Les données ne sont pas enregistrées : ${messageErreur(error, 'refus de la base.')}` }
          : { genre: 'ok', texte: `Les données des déductions du médecin de ${annee} sont enregistrées.` })
        if (!error) setSaisie(SAISIE_VIERGE)
      } else {
        // Ni le dossier ni l'année ne changent (la garde) : la modification ne réécrit que les cinq champs déclarés.
        const { data, error } = await retenirLaVersionLue(
          supabase.from('deductions_du_medecin').update(jugee.champs).eq('id', remplacee.id), remplacee, ['modifiee_le'],
        ).select('id, modifiee_le').maybeSingle()
        setMessage(error
          ? { genre: 'erreur', texte: gesteDuCabinetCoupe(error, 'les données sont peut-être modifiées', 'les déductions du médecin')
            ?? `Les données ne sont pas modifiées : ${messageErreur(error, 'refus de la base.')}` }
          : data === null
            ? { genre: 'erreur', texte: 'Les données ne sont pas modifiées : elles ont changé depuis, ou la base l’a refusé. Elles sont relues.' }
            : { genre: 'ok', texte: `Les données des déductions du médecin de ${annee} sont modifiées.` })
        if (!error && data !== null) { setSaisie(SAISIE_VIERGE); setEnModification(false) }
      }
      await relire()
    } finally {
      deductionsEnCours.current = false
      setOccupe(false)
    }
  }

  async function retirer() {
    if (deductionsEnCours.current) return
    if (ligne === null || retraitRetenu(ligne, anneesValidees) !== null) return
    if (!window.confirm(confirmationDuRetrait(ligne))) return
    deductionsEnCours.current = true
    setOccupe(true)
    setMessage(null)
    try {
      const { data, error } = await retenirLaVersionLue(
        supabase.from('deductions_du_medecin').delete().eq('id', ligne.id), ligne, ['modifiee_le'],
      ).select('id').maybeSingle()
      const refus = error ?? (data === null ? AUCUNE_LIGNE_RETIREE : null)
      setMessage(refus
        ? { genre: 'erreur', texte: gesteDuCabinetCoupe(refus, 'les données sont peut-être retirées', 'les déductions du médecin')
          ?? `Les données ne sont pas retirées : ${messageErreur(refus, 'refus de la base.')}` }
        : { genre: 'ok', texte: `Les données des déductions du médecin de ${annee} sont retirées.` })
      if (!refus) { setSaisie(SAISIE_VIERGE); setEnModification(false) }
      await relire()
    } finally {
      deductionsEnCours.current = false
      setOccupe(false)
    }
  }

  if (lecture === null || lecture.dossierId !== dossierId) {
    return <div className="card" style={{ marginBottom: 20 }}><p className="muted" style={{ margin: 0 }}>Chargement…</p></div>
  }
  if (lecture.etat === 'absentes') return null
  if (lecture.etat === 'illisibles') {
    return (
      <div className="card" style={{ marginBottom: 20 }}>
        <BandeauLecturePartielle quoi="Les données des déductions du médecin conventionné" accord="lues" motif={lecture.motif}
          consequence="Elles ne se disent, ne se modifient ni ne se retirent d’ici, et rien ne s’en calcule." />
      </div>
    )
  }
  if (section === null || lues === null) return null
  if (!section.offerte) {
    return section.phrase === null ? null : (
      <div className="card" style={{ marginBottom: 20 }}><p className="muted" style={{ margin: 0 }}>{section.phrase}</p></div>
    )
  }

  const proposition = lues.voletSocial.etat === 'lu'
    ? propositionDuVoletSocial(lues.voletSocial.annees.find((v) => v.annee === annee), annee) : null
  const ecarts = ligne === null || proposition === null ? [] : ecartsAuVoletSocial(ligne, proposition)
  const calcul = ligne === null ? null : calculDeLaLigne(ligne, lues.formeJuridique)
  const option = ligne === null ? null : phraseDeLOption(ligne)
  const retraitRefuse = ligne === null ? null : retraitRetenu(ligne, anneesValidees)

  return (
    <div className="card" style={{ marginBottom: 20 }} aria-label={`Déductions du médecin conventionné ${annee}`} ref={conteneur}>
      <strong>Déductions du médecin conventionné — {annee} (DF, DG, DH de la 2035-B)</strong>
      {ligne === null ? (
        <p className="muted" style={{ margin: '4px 0' }}>Rien n’est dit pour {annee}.</p>
      ) : (
        <>
          <ul style={{ margin: '4px 0', paddingLeft: 18 }}>
            <li>Secteur : {ligne.secteur === null ? 'non dit' : LIBELLES_DES_SECTEURS[ligne.secteur]}</li>
            <li>Catégorie du groupe III : {ligne.categorie === null ? 'non dite' : LIBELLES_DES_CATEGORIES[ligne.categorie]}</li>
            <li>Option des 2 % : {ligne.option_2_pourcent === null ? 'non dite' : ligne.option_2_pourcent ? 'choisie' : 'non choisie'}</li>
            <li>Honoraires conventionnels : {ligne.honoraires_conventionnels_centimes === null ? 'non dits'
              : formatMoney(ligne.honoraires_conventionnels_centimes / 100)}</li>
            <li>Dépôt de la 2035 : {ligne.depot_de_la_2035 === null ? 'non dit' : LIBELLES_DES_DEPOTS[ligne.depot_de_la_2035]}</li>
          </ul>
          {option !== null && <p className="muted" style={{ margin: '2px 0' }}>{option}</p>}
          {ecarts.map((e) => <p key={e} className="muted" style={{ margin: '2px 0' }} data-ecart-au-volet-social="">Attention : {e}.</p>)}
          {calcul !== null && (calcul.ok ? (
            <div data-calcul-des-deductions="">
              <p style={{ margin: '2px 0' }}>{calcul.dh}</p>
              <p style={{ margin: '2px 0' }}>{calcul.dg}</p>
              <p style={{ margin: '2px 0' }}>{calcul.df}</p>
              {calcul.avertissements.map((a) => <p key={a} className="muted" style={{ margin: '2px 0' }}>Attention : {a}.</p>)}
            </div>
          ) : (
            <div data-calcul-des-deductions="">
              <p className="muted" style={{ margin: '2px 0' }}>Les déductions ne se calculent pas encore :</p>
              <ul style={{ margin: '2px 0', paddingLeft: 18 }}>{calcul.refus.map((r) => <li key={r} className="muted">{r}</li>)}</ul>
            </div>
          ))}
          {retenu === null && !enModification && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-secondary btn-sm" disabled={occupe}
                onClick={() => { setEnModification(true); setSaisie(saisieDeLaLigne(ligne)); setMessage(null) }}>
                Modifier
              </button>
              {retraitRefuse === null && (
                <button type="button" className="btn btn-danger btn-sm" disabled={occupe} onClick={() => { void retirer() }}>
                  Retirer
                </button>
              )}
            </div>
          )}
        </>
      )}
      <p className="muted" style={{ margin: '4px 0' }}>Rien de ces calculs n’entre encore dans la 2035 (ligne 43, CL) : ils se disent ici seulement.</p>

      {retenu !== null ? (
        <p className="muted" style={{ margin: '4px 0' }} data-refus-des-deductions="">{retenu.refus}</p>
      ) : jugee !== null && (
        <>
          <p style={{ margin: '8px 0 4px' }}>{enModification ? `Modifier les données de ${annee}` : `Dire les données de ${annee}`}</p>
          {lues.voletSocial.etat === 'illisible' ? (
            <p className="muted" style={{ margin: '2px 0' }} data-proposition-du-volet-social="">
              Le volet social n’est pas lu en entier ({lues.voletSocial.motif}) : rien n’en est proposé.
            </p>
          ) : proposition !== null && !proposition.proposee ? (
            <p className="muted" style={{ margin: '2px 0' }} data-proposition-du-volet-social="">{proposition.phrase}</p>
          ) : proposition !== null && proposition.proposee && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }} data-proposition-du-volet-social="">
              <p className="muted" style={{ margin: '2px 0' }}>{phraseDeLaProposition(proposition, annee)}</p>
              <button type="button" className="btn btn-secondary btn-sm" disabled={occupe}
                onClick={() => { setSaisie((s) => saisieAvecLaProposition(s, proposition)) }}>
                Reprendre du volet social
              </button>
            </div>
          )}
          <div className="field-row aligne-bas" style={{ flexWrap: 'wrap' }}>
            <label className="field">
              Secteur conventionnel
              <select value={saisie.secteur} disabled={occupe} onChange={(e) => changer({ secteur: e.target.value as SaisieDesDeductions['secteur'] })}>
                <option value="">Non dit</option>
                {VALEURS_DES_DEDUCTIONS_DU_MEDECIN.secteur.map((v) => <option key={v} value={v}>{LIBELLES_DES_SECTEURS[v]}</option>)}
              </select>
            </label>
            <label className="field">
              Catégorie du barème du groupe III
              <select value={saisie.categorie} disabled={occupe} onChange={(e) => changer({ categorie: e.target.value as SaisieDesDeductions['categorie'] })}>
                <option value="">Non dite</option>
                {CATEGORIES_OFFERTES.map((v) => <option key={v} value={v}>{LIBELLES_DES_CATEGORIES[v]}</option>)}
              </select>
            </label>
            <label className="field">
              Option des 2 %
              <select value={saisie.option} disabled={occupe} onChange={(e) => changer({ option: e.target.value as SaisieDesDeductions['option'] })}>
                <option value="">Non dite</option>
                <option value="oui">Choisie pour l’année</option>
                <option value="non">Non choisie (frais réels)</option>
              </select>
            </label>
            <label className="field">
              Honoraires conventionnels (relevé SNIR, sans dépassements, €)
              <ChampNombre regles={REGLES_D_UN_MONTANT_DE_SORTIE} value={saisie.honoraires} disabled={occupe} onChange={(e) => changer({ honoraires: e.target.value })} />
            </label>
            <label className="field">
              Dépôt de la 2035
              <select value={saisie.depot} disabled={occupe} onChange={(e) => changer({ depot: e.target.value as SaisieDesDeductions['depot'] })}>
                <option value="">Non dit</option>
                {VALEURS_DES_DEDUCTIONS_DU_MEDECIN.depot_de_la_2035.map((v) => <option key={v} value={v}>{LIBELLES_DES_DEPOTS[v]}</option>)}
              </select>
            </label>
          </div>
          {!jugee.ok && (
            <p className={jugee.vide ? 'muted' : 'error-text'} style={{ margin: '4px 0' }} data-refus-des-deductions="">{jugee.refus}</p>
          )}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary btn-sm" disabled={occupe || !jugee.ok} onClick={() => { void enregistrer() }}>
              {occupe ? 'Enregistrement…' : enModification ? 'Enregistrer les changements' : 'Enregistrer les données'}
            </button>
            {enModification && (
              <button type="button" className="btn btn-secondary btn-sm" disabled={occupe}
                onClick={() => { setEnModification(false); setSaisie(SAISIE_VIERGE); setMessage(null) }}>
                Annuler
              </button>
            )}
          </div>
        </>
      )}
      {message !== null && (message.genre === 'ok'
        ? <p role="status" style={{ margin: '4px 0' }} data-focus-apres-geste="">{message.texte}</p>
        : <p className="error-text" role="alert" data-focus-apres-geste="">{message.texte}</p>)}
      <CategoriesCouvertes dossierId={dossierId} annee={annee} option={ligne?.option_2_pourcent ?? null} prevues={CATEGORIES_COUVERTES_PREVUES} />
    </div>
  )
}
