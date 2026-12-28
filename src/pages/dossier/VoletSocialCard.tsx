import { useCallback, useEffect, useRef, useState } from 'react'
import { typo } from '../../lib/typographie'
import ChampNombre from '../../components/ChampNombre'
import { lireLaSaisie, MONTANT_POSITIF, nombreEnSaisie, refusDesSaisies } from '../../lib/saisieDecimale'
import { supabase } from '../../lib/supabase'
import { arrondirPourFormulaire } from '../../lib/cases2035'
import { formaterMontant } from '../../lib/gabarit2035'
import {
  AUXILIAIRES_MEDICAUX, LIBELLES_PROFESSION, METIERS_CIPAV, PROFESSIONS_CIPAV_PREVUES, estimerCotisationsUrssaf, natureAbattement,
  professionsOffertes, ratioConventionne, recettesBrutesRetenues,
} from '../../lib/voletSocialPamc'
import type { CotisationDeclaree, ProfessionLiberale, VoletSocialPamc } from '../../lib/types'
import {
  REGULARISATION_DES_COTISATIONS_EXPORTEE, estimerLaRegularisation, type RegularisationEstimee,
} from '../../lib/regularisationDesCotisations'
import { aujourdHuiAParis } from '../../lib/format'
import {
  CASES_DU_MEDECIN_PREVUES, EXONERATION_EN_ZONE_PRIORITAIRE_PREVUE, PARAMETRES_DES_COTISATIONS_EXPORTES, casesDuMedecinDeLExercice,
  parametresDeLEstimation, type LectureDesParametres,
} from '../../lib/parametresDesCotisations'
import { lireLesParametresDesCotisations } from '../../lib/parametresDesCotisationsLecture'
import type { EntreeEstimation, ParametresEstimation } from '../../lib/voletSocialPamc'
import {
  caisseDe, ceQueLEstimationNeFaitPas, cumulDesCases, definitivesDeLUrssaf, demandeLeCumul, estimerLaRetraiteAffichee,
  hypothesesDeLaRetraite, lignesDeLaRetraite, phraseDeLaCaisse, titreDeLaRetraite, type CasesDeLaRetraite, type CumulChoisi,
} from '../../lib/retraiteAffichee'
import type { ResultatRetraite } from '../../lib/retraiteDesLiberaux'
import { phraseDeLOptam } from '../../lib/aideOptamNonEstimee'
import ParametresDesCotisationsCard from './ParametresDesCotisationsCard'
import { messageErreur } from '../../lib/messageErreur'
import { useDerniereLecture } from '../../lib/derniereLecture'

// Le volet social d'un praticien ou auxiliaire médical conventionné, sous le report du revenu brut
// social (ligne 27 de la feuille de route, décision du cabinet du 28/09/2026) : les rubriques propres
// à ces professions, et l'estimation des cotisations que l'Urssaf appellera sur ces revenus.
//
// AFFICHÉ SUR TOUS LES DOSSIERS À PARTIR DE 2025, et l'intitulé dit à qui il s'adresse : c'est le
// choix du cabinet, plutôt qu'une case « conventionné » de plus à tenir dans Informations.
//
// LES CHIFFRES DU SNIR SONT GARDÉS (table `volet_social_pamc`, une ligne par exercice) : ils ne
// viennent pas de la comptabilité, et les retaper à chaque visite serait la saisie que
// l'application existe pour éviter. D'où la règle déjà payée trois fois ailleurs : une lecture
// ratée ne laisse JAMAIS un formulaire vide qu'« Enregistrer » écrirait par-dessus ce qui existe —
// le formulaire ne s'affiche que sur une lecture réussie.
//
// LA CIPAV (ligne 27.1, RET-Q1 ; la profession `liberal_cipav`, offerte sous `PROFESSIONS_CIPAV_PREVUES`) : ni rubrique du
// SNIR, ni remplaçant, ni prise en charge, ni CURPS — la carte les tait ; enregistrée, la ligne les écrit NULLES (un champ
// devenu sans objet se remet à zéro dans la même écriture), et la carte le dit avant le clic. Sa retraite est recouvrée
// par l'Urssaf : la régularisation confronte aux échéances de l'Urssaf le volet ET la retraite.

// Une lecture garde l'exercice pour lequel elle a été faite : voir `lu` plus bas.
type Lecture =
  | { etat: 'chargement' }
  | { etat: 'lue'; annee: number; ligne: VoletSocialPamc | null }
  | { etat: 'erreur'; annee: number; message: string }

interface Champs {
  profession: ProfessionLiberale | ''
  remplacant: boolean
  recettesBrutes: string
  honoraires: string
  depassements: string
  structures: string
}

function champsDe(ligne: VoletSocialPamc | null): Champs {
  const texte = (n: number | null | undefined) => (n == null ? '' : nombreEnSaisie(n))
  return {
    profession: ligne?.profession ?? '',
    remplacant: ligne?.remplacant ?? false,
    recettesBrutes: texte(ligne?.recettes_brutes),
    honoraires: texte(ligne?.honoraires_conventionnes),
    depassements: texte(ligne?.depassements),
    structures: texte(ligne?.recettes_structures),
  }
}

// Un champ vide vaut « pas saisi » (null), jamais zéro : un zéro se saisit. Le texte se lit par la règle de tout champ de
// nombre (lib/saisieDecimale.ts) : ce qu'elle refuse — une virgule et un point à la fois, un signe — est invalide.
function montant(texte: string): number | null | 'invalide' {
  const lu = lireLaSaisie(texte, MONTANT_POSITIF)
  return lu.etat === 'vide' ? null : lu.etat === 'lu' ? lu.valeur : 'invalide'
}

// Un montant ne se coupe pas en fin de ligne : `formaterMontant` est fait pour le PDF (pdf-lib n'écrit que du WinAnsi) et sépare
// tout par des espaces ordinaires — « 60 000 » restait au bout d'une ligne et « € » passait à la suivante. À l'écran, comme
// `formatMoney` mais à l'euro : espaces fines insécables entre les milliers, insécable avant l'euro.
const euros = (n: number) => `${formaterMontant(Math.round(n)).replace(/ /g, '\u202f')}\u00a0€`

const ABATTEMENT: Record<ReturnType<typeof natureAbattement>, string> = {
  taux: "l'abattement de 26 %",
  plancher: "l'abattement minimal, 1,76 % du plafond de la sécurité sociale",
  plafond: "l'abattement maximal, 130 % du plafond de la sécurité sociale",
}

export default function VoletSocialCard({ dossierId, annee, valeurs, formulaireValide, blocage, cotisations = null, exerciceValide = false, autresImpotsNonRendus }: {
  dossierId: string
  // La part « autres impôts » des échéances de l'exercice (la CFP et la CURPS en BS, EXP58-Q6), en centimes, que le revenu brut
  // social ne rend pas (renvoi 26) : non nulle, l'estimation le dit (REL2035-Q1 (A)). Sans valeur par défaut.
  autresImpotsNonRendus: number
  annee: number
  valeurs: Map<string, number>
  // Les cases à l'euro d'une 2035 VALIDÉE, telles que la base les garde : le volet part d'elles, comme le report sur la déclaration
  // des revenus de la même carte, jamais d'un nouvel arrondi de `valeurs` (relecture du 12/12/2026). Absentes, l'arrondi du calcul.
  formulaireValide?: Map<string, number>
  // Les échéances du dossier, LUES EN ENTIER, et l'exercice validé ou non : la régularisation estimée (TNS-Q2), sous
  // `REGULARISATION_DES_COTISATIONS_EXPORTEE`. Nulles, ou sous un blocage, la carte n'en dit rien.
  cotisations?: readonly CotisationDeclaree[] | null
  exerciceValide?: boolean
  // Non nul quand une entrée de la déclaration n'a pas été lue en entier : la proposition des
  // recettes et l'estimation reposeraient sur une 2035 amputée, elles se suspendent.
  blocage: string | null
}) {
  const commencerRelireLesParametres = useDerniereLecture()
  const [lecture, setLecture] = useState<Lecture>({ etat: 'chargement' })
  const [champs, setChamps] = useState<Champs>(champsDe(null))
  const [enregistrement, setEnregistrement] = useState(false)
  const [message, setMessage] = useState<{ annee: number; texte: string } | null>(null)
  // Verrou posé avant tout `await`, relâché dans le `finally` : deux « Enregistrer » rapprochés
  // n'écrivent qu'une fois.
  const enregistrementEnCours = useRef(false)

  // LES PARAMÈTRES DES COTISATIONS (TNS-Q1, TNS-Q4), sous leur drapeau : lus pour CE dossier, gardés avec l'identifiant lu.
  // Drapeau baissé, rien ne se lit et l'estimation reçoit `{ tenus: false }`, celle d'hier.
  const [parametresLus, setParametresLus] = useState<LectureDesParametres | null>(null)
  const relireLesParametres = useCallback(async () => {
    const courante = commencerRelireLesParametres()
    const lue = await lireLesParametresDesCotisations(dossierId)
    if (!courante()) return
    setParametresLus(lue)
  }, [dossierId, commencerRelireLesParametres])
  useEffect(() => {
    if (!PARAMETRES_DES_COTISATIONS_EXPORTES) return
    let annule = false
    void lireLesParametresDesCotisations(dossierId).then((lue) => { if (!annule) setParametresLus(lue) })
    return () => { annule = true }
  }, [dossierId])
  const parametresDuDossier = parametresLus !== null && parametresLus.dossierId === dossierId ? parametresLus : null
  const parametres: ParametresEstimation | null = PARAMETRES_DES_COTISATIONS_EXPORTES
    ? parametresDeLEstimation(parametresDuDossier, annee)
    : { tenus: false }

  useEffect(() => {
    let annule = false
    ;(async () => {
      const { data, error } = await supabase
        .from('volet_social_pamc').select('*').eq('dossier_id', dossierId).eq('annee', annee).maybeSingle()
      if (annule) return
      if (error) {
        setLecture({ etat: 'erreur', annee, message: messageErreur(error, 'Lecture impossible.') })
        return
      }
      const ligne = (data as VoletSocialPamc | null) ?? null
      setLecture({ etat: 'lue', annee, ligne })
      setChamps(champsDe(ligne))
    })()
    return () => { annule = true }
  }, [dossierId, annee])

  // Les montants tels que le formulaire les porte, à l'euro — ceux que l'administration préremplit.
  const formulaire = formulaireValide ?? arrondirPourFormulaire(valeurs, annee)
  const recettesNettes = formulaire.get('AD') ?? 0
  const revenuBrutSocial = (formulaire.get('DD') ?? 0) - (formulaire.get('DC') ?? 0)

  const saisis = {
    recettesBrutes: montant(champs.recettesBrutes),
    honoraires: montant(champs.honoraires),
    depassements: montant(champs.depassements),
    structures: montant(champs.structures),
  }
  const cipav = champs.profession === 'liberal_cipav'
  // Pour la CIPAV, les rubriques du SNIR sont sans objet : elles ne se jugent pas, et s'écriront nulles.
  const invalide = !cipav && Object.values(saisis).some((v) => v === 'invalide')
  // La raison du premier champ refusé, sous son nom (estimation-tab#3) : un séparateur ambigu ne se dit pas « négatif ».
  const raisonDuRefus = !invalide ? null : refusDesSaisies([
    ['Recettes brutes totales (DSCS)', champs.recettesBrutes, MONTANT_POSITIF],
    ['Honoraires conventionnés, SNIR (DSAV)', champs.honoraires, MONTANT_POSITIF],
    ['Dépassements, SNIR (DSAW)', champs.depassements, MONTANT_POSITIF],
    ['Recettes en structures de soins (DSAT)', champs.structures, MONTANT_POSITIF],
  ])
  const nombre = (v: number | null | 'invalide') => (v === 'invalide' ? null : v)
  const recettes = recettesBrutesRetenues({ recettes_brutes: nombre(saisis.recettesBrutes) }, recettesNettes)
  const ratio = ratioConventionne(nombre(saisis.honoraires), recettes.montant)
  // Des paramètres pas encore lus, ou lus en partie : l'estimation se tait, et le dit.
  // L'entrée de l'estimation, UNE SEULE FOIS : l'Urssaf et la caisse de retraite (ligne 27.1) la reçoivent telle quelle.
  const entree: EntreeEstimation | null = parametres === null
    ? null
    : {
        annee,
        profession: champs.profession === '' ? null : champs.profession,
        remplacant: champs.remplacant,
        revenuBrutSocial,
        revenuProfessionnelPositif: (formulaire.get('CP') ?? 0) > 0,
        recettesBrutes: recettes.montant,
        honorairesConventionnes: nombre(saisis.honoraires),
        depassements: nombre(saisis.depassements),
        parametres,
      }
  const estimation: ReturnType<typeof estimerCotisationsUrssaf> = entree === null
    ? {
        disponible: false,
        motif: parametresDuDossier === null
          ? 'Les paramètres des cotisations se lisent : l’estimation attend.'
          : 'Les paramètres des cotisations n’ont pas été lus en entier : l’estimation se tait.',
      }
    : estimerCotisationsUrssaf(entree)

  // LE CUMUL EMPLOI-RETRAITE ET LA DISPENSE DES DÉBUTS D'UN MÉDECIN (RET-Q2). Sans leurs cases en base
  // (`CASES_DU_MEDECIN_PREVUES` baissé), le cumul est un choix local, non enregistré, sans valeur par défaut, qui ne vaut que
  // pour le dossier et l'exercice où il a été fait ; levé, l'un et l'autre viennent des paramètres de l'exercice, que la
  // carte des paramètres offre, et le choix local disparaît.
  const cleDuCumul = `${dossierId}:${annee}`
  const [cumulDit, setCumulDit] = useState<{ cle: string; choix: CumulChoisi }>({ cle: '', choix: 'non_renseigne' })
  const cumul: CumulChoisi = cumulDit.cle === cleDuCumul ? cumulDit.choix : 'non_renseigne'
  const casesLues = CASES_DU_MEDECIN_PREVUES ? casesDuMedecinDeLExercice(parametresDuDossier, annee, EXONERATION_EN_ZONE_PRIORITAIRE_PREVUE) : null
  // L'exonération de 2025 en zone d'intervention prioritaire (RET2-Q2) : tenue sous son drapeau, lue de l'exercice.
  const cases: CasesDeLaRetraite = !CASES_DU_MEDECIN_PREVUES
    ? { tenues: false, cumulChoisi: cumul }
    : {
        tenues: true, cumul: casesLues?.cumulEmploiRetraite ?? null, dispense: casesLues?.dispenseComplementaire ?? null,
        exoneration: EXONERATION_EN_ZONE_PRIORITAIRE_PREVUE
          ? { tenue: true, exoneration: casesLues?.exonerationZonePrioritaire ?? null }
          : { tenue: false },
      }
  // La retraite, sur la MÊME entrée ; et ce que l'Urssaf appelle en tout — pour la CIPAV, la retraite comprise.
  const retraite: ResultatRetraite | null = entree === null ? null : estimerLaRetraiteAffichee(entree, cases)
  const definitives = definitivesDeLUrssaf(estimation, retraite, entree?.profession ?? null)

  // UN AUTRE EXERCICE EST UNE AUTRE LIGNE. La carte reste montée quand l'exercice change dans l'en-tête : sans ceci elle
  // montrait sous « Volet social 2026 » les chiffres de 2025 jusqu'au retour de la lecture — et « Enregistrer » les écrivait
  // sur 2026, par-dessus ce qui y est peut-être enregistré. Une lecture, comme un message, ne vaut que pour l'exercice
  // pour lequel elle a été faite ; pour un autre, la carte est en chargement.
  const lu: Lecture = lecture.etat !== 'chargement' && lecture.annee === annee ? lecture : { etat: 'chargement' }
  const texteMessage = message !== null && message.annee === annee ? message.texte : null

  const enregistre = lu.etat === 'lue' ? champsDe(lu.ligne) : null
  const modifie = enregistre !== null && JSON.stringify(enregistre) !== JSON.stringify(champs)

  async function enregistrer() {
    if (enregistrementEnCours.current || lu.etat !== 'lue' || invalide) return
    enregistrementEnCours.current = true
    setEnregistrement(true)
    setMessage(null)
    try {
      const { data, error } = await supabase
        .from('volet_social_pamc')
        .upsert({
          dossier_id: dossierId,
          annee,
          profession: champs.profession === '' ? null : champs.profession,
          remplacant: cipav ? false : champs.remplacant,
          recettes_brutes: cipav ? null : nombre(saisis.recettesBrutes),
          honoraires_conventionnes: cipav ? null : nombre(saisis.honoraires),
          depassements: cipav ? null : nombre(saisis.depassements),
          recettes_structures: cipav ? null : nombre(saisis.structures),
        }, { onConflict: 'dossier_id,annee' })
        .select()
        .single()
      if (error) {
        setMessage({ annee, texte: messageErreur(error, 'L’enregistrement n’a pas abouti.') })
        return
      }
      const ligne = data as VoletSocialPamc
      setLecture({ etat: 'lue', annee, ligne })
      setChamps(champsDe(ligne))
      setMessage({ annee, texte: 'Enregistré.' })
    } catch (err) {
      setMessage({ annee, texte: messageErreur(err, 'L’enregistrement n’a pas abouti.') })
    } finally {
      enregistrementEnCours.current = false
      setEnregistrement(false)
    }
  }

  const changer = (champ: keyof Champs) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const valeur = e.target instanceof HTMLInputElement && e.target.type === 'checkbox' ? e.target.checked : e.target.value
    setChamps((c) => ({ ...c, [champ]: valeur }))
    setMessage(null)
  }

  const medecinOuDentiste = champs.profession !== '' && !['auxiliaire_medical', 'sage_femme', 'liberal_cipav'].includes(champs.profession)
  // Des chiffres du SNIR (ou la case du remplaçant) que l'enregistrement d'une profession de la CIPAV videra.
  const snirAVider = cipav && enregistre !== null &&
    (enregistre.remplacant || [enregistre.recettesBrutes, enregistre.honoraires, enregistre.depassements, enregistre.structures].some((t) => t !== ''))

  return (
    <div style={{ padding: '12px 16px 16px', borderTop: '1px solid var(--color-border)', fontSize: '0.9rem' }}>
      <strong>Volet social {annee} — {cipav ? 'profession libérale relevant de la CIPAV' : 'praticien ou auxiliaire médical conventionné'}</strong>
      {cipav ? (
        <p className="muted" style={{ margin: '4px 0 10px' }}>
          Une profession relevant de la CIPAV ne déclare aucune des rubriques des praticiens conventionnés (DSCS à DSAT) :
          l'Urssaf calcule ses cotisations sur le revenu brut social, et recouvre aussi sa retraite.
        </p>
      ) : (
        <p className="muted" style={{ margin: '4px 0 10px' }}>
          Les rubriques propres aux praticiens conventionnés (notice 2041-DRI). Les chiffres du relevé
          SNIR se saisissent ici et restent enregistrés pour cet exercice. DSCS, DSAV, DSAW et DSAU sont
          obligatoires : sans l'une d'elles, l'Urssaf calcule les cotisations sans la prise en charge de
          l'Assurance maladie.
        </p>
      )}

      {lu.etat === 'chargement' && <p className="muted">Chargement…</p>}
      {lu.etat === 'erreur' && (
        <p className="error-text">
          Les chiffres enregistrés n'ont pas pu être lus ({lu.message}). La saisie est suspendue
          pour ne pas écraser ce qui existe peut-être : recharger la page.
        </p>
      )}

      {lu.etat === 'lue' && (
        <>
          <div className="field-row">
            <div className="field">
              <label htmlFor={`profession-${annee}`}>Profession</label>
              <select id={`profession-${annee}`} value={champs.profession} onChange={changer('profession')} style={{ maxWidth: '100%' }}>
                <option value="">— à choisir —</option>
                {professionsOffertes(PROFESSIONS_CIPAV_PREVUES, champs.profession).map((p) => <option key={p} value={p}>{LIBELLES_PROFESSION[p]}</option>)}
              </select>
              <span className="muted" style={{ fontSize: '0.8rem' }}>
                {cipav ? `CIPAV : ${METIERS_CIPAV}.` : `Auxiliaire médical : ${AUXILIAIRES_MEDICAUX}.`}
              </span>
            </div>
            {!cipav && <div className="field">
              <label>
                <input type="checkbox" checked={champs.remplacant} onChange={changer('remplacant')} style={{ marginRight: 6 }} />
                Remplaçant exclusif au 1er janvier
              </label>
              {champs.remplacant && (
                <span className="muted" style={{ fontSize: '0.8rem' }}>
                  Remplaçant : DSAV porte les rétrocessions reçues (la rubrique n'est pas préremplie),
                  et DSAW vaut zéro.
                </span>
              )}
            </div>}
          </div>
          {!cipav && <>
          <div className="field-row">
            <div className="field">
              <label htmlFor={`dscs-${annee}`}>Recettes brutes totales (DSCS)</label>
              <ChampNombre id={`dscs-${annee}`} regles={MONTANT_POSITIF} value={champs.recettesBrutes}
                placeholder={blocage ? '' : String(recettesNettes)} onChange={changer('recettesBrutes')} />
            </div>
            <div className="field">
              <label htmlFor={`dsav-${annee}`}>Honoraires conventionnés, SNIR (DSAV)</label>
              <ChampNombre id={`dsav-${annee}`} regles={MONTANT_POSITIF} value={champs.honoraires} onChange={changer('honoraires')} />
            </div>
            <div className="field">
              <label htmlFor={`dsaw-${annee}`}>Dépassements, SNIR (DSAW)</label>
              <ChampNombre id={`dsaw-${annee}`} regles={MONTANT_POSITIF} value={champs.depassements} onChange={changer('depassements')} />
            </div>
            <div className="field">
              <label htmlFor={`dsat-${annee}`}>Recettes en structures de soins (DSAT)</label>
              <ChampNombre id={`dsat-${annee}`} regles={MONTANT_POSITIF} value={champs.structures} onChange={changer('structures')} />
            </div>
          </div>
          <p className="muted" style={{ marginTop: -6 }}>
            Recettes brutes laissées vides : l'application reprend la ligne 4 de la 2035-A (recettes
            nettes des débours et des honoraires rétrocédés) ; la notice ne nomme aucune ligne, et DSCS
            porte toutes les activités non salariées — y ajouter celles que cette 2035 ne porte pas. Les
            honoraires du SNIR se corrigent des remplacements, des rétrocessions, des indemnités des
            mandats conventionnels, des sommes CPTS et MSP, de l'article 51, du FNPEIS et des protocoles
            de coopération ; pour un pédicure-podologue, des orthèses plantaires, que le relevé de mars
            2026 ne compte pas. Structures de soins : EHPAD,
            SSIAD, HAD, CMPP… — prise en charge seulement si le cabinet de ville fait au moins 15 % de
            l'activité.
          </p>
          </>}
          {snirAVider && (
            <p className="muted">
              Enregistrer videra les chiffres du relevé SNIR et la case « remplaçant » de cet exercice : ils sont sans objet
              pour une profession relevant de la CIPAV.
            </p>
          )}
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <button className="btn btn-primary btn-sm" onClick={enregistrer} disabled={enregistrement || !modifie || invalide}>
              {enregistrement ? 'Enregistrement…' : 'Enregistrer'}
            </button>
            {modifie && !enregistrement && <span className="badge badge-neutral">modifications non enregistrées</span>}
            {raisonDuRefus !== null && <span className="error-text">{raisonDuRefus}</span>}
            {texteMessage && <span className={texteMessage === 'Enregistré.' ? 'muted' : 'error-text'}>{texteMessage}</span>}
          </div>

          {blocage ? (
            <p className="error-text" style={{ marginTop: 10 }}>
              Une entrée de la déclaration n'a pas été lue en entier ({blocage}) : les recettes
              proposées et l'estimation des cotisations sont suspendues.
            </p>
          ) : (
            <>
              {!cipav && <>
              <div className="table-scroll tableau-adaptable" style={{ marginTop: 12 }}>
                <table className="table-empilable-etroite table-empilable-sans-jeu">
                  <thead>
                    <tr><th>Rubrique</th><th>Libellé</th><th style={{ textAlign: 'right' }}>À déclarer</th></tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td data-libelle="Rubrique" style={{ fontFamily: 'monospace' }}>DSCS</td>
                      {/* Un seul bloc : replié en fiche, le libellé et sa précision côte à côte s'écrasaient jusqu'à couper leurs mots. */}
                      <td data-libelle="Libellé">
                        <span>
                          Recettes brutes totales
                          <span className="muted" style={{ marginLeft: 8, fontSize: '0.85em' }}>
                            {recettes.proposees ? 'proposées : ligne 4 de la 2035-A' : 'saisies'}
                          </span>
                        </span>
                      </td>
                      <td data-libelle="À déclarer" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{euros(recettes.montant)}</td>
                    </tr>
                    <tr>
                      <td data-libelle="Rubrique" style={{ fontFamily: 'monospace' }}>DSAV</td>
                      <td data-libelle="Libellé">Recettes tirées d'actes conventionnés</td>
                      <td data-libelle="À déclarer" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                        {nombre(saisis.honoraires) == null ? <span className="muted">à saisir</span> : euros(nombre(saisis.honoraires)!)}
                      </td>
                    </tr>
                    <tr>
                      <td data-libelle="Rubrique" style={{ fontFamily: 'monospace' }}>DSAW</td>
                      <td data-libelle="Libellé">Dépassements d'honoraires</td>
                      <td data-libelle="À déclarer" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                        {nombre(saisis.depassements) == null ? <span className="muted">à saisir (0 s'il n'y en a pas)</span> : euros(nombre(saisis.depassements)!)}
                      </td>
                    </tr>
                    <tr>
                      <td data-libelle="Rubrique" style={{ fontFamily: 'monospace' }}>DSAU</td>
                      <td data-libelle="Libellé">Ratio conventionné</td>
                      <td data-libelle="À déclarer" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                        {ratio.ratio === null ? <span className="muted">—</span> : ratio.ratio.toFixed(2).replace('.', ',')}
                      </td>
                    </tr>
                    <tr>
                      <td data-libelle="Rubrique" style={{ fontFamily: 'monospace' }}>DSAT</td>
                      <td data-libelle="Libellé">Recettes en structures de soins</td>
                      <td data-libelle="À déclarer" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                        {nombre(saisis.structures) == null ? <span className="muted">—</span> : euros(nombre(saisis.structures)!)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              {ratio.motif && <p className="muted" style={{ marginTop: 6 }}>{ratio.motif}</p>}
              <p className="muted" style={{ marginTop: 6 }}>
                Second déclarant : DSDS, DSBV, DSBW, DSBU et DSBT.
                {medecinOuDentiste && ' Médecins adhérents à l’OPTAM (DSAX, DSAY) et chirurgiens-dentistes (taux DSAZ) : à reprendre du relevé complémentaire.'}
                {' '}L'application ne connaît pas les indemnités journalières perçues (DSDX, préremplies),
                les autres revenus de remplacement (DSCZ) ni les chèques-vacances (DSCN) : à vérifier sur
                la déclaration.
              </p>
              </>}

              {PARAMETRES_DES_COTISATIONS_EXPORTES && (
                <ParametresDesCotisationsCard dossierId={dossierId} annee={annee} lecture={parametresDuDossier}
                  profession={champs.profession === '' ? null : champs.profession} exerciceValide={exerciceValide}
                  onRelire={relireLesParametres} />
              )}
              <EstimationCotisations annee={annee} revenuBrutSocial={revenuBrutSocial} resultat={estimation} cipav={cipav}
                avecStructures={!cipav && (nombre(saisis.structures) ?? 0) > 0} parametresTenus={parametres?.tenus === true}
                autresImpotsNonRendus={autresImpotsNonRendus} optam={phraseDeLOptam(entree?.profession ?? null)} />
              <EstimationRetraite profession={entree?.profession ?? null} resultat={retraite} annee={annee}
                totalUrssaf={cipav && definitives.disponible ? definitives.estimation.total : null}
                motifSansEntree={estimation.disponible ? null : estimation.motif}
                cases={cases} onCumul={(choix) => setCumulDit({ cle: cleDuCumul, choix })} />
              {REGULARISATION_DES_COTISATIONS_EXPORTEE && cotisations !== null && (
                <Regularisation resultat={estimerLaRegularisation({
                  annee, definitives, echeances: cotisations, exerciceValide, aujourdhui: aujourdHuiAParis(),
                  retraiteRecouvreeParLUrssaf: caisseDe(entree?.profession ?? null) === 'cipav',
                })} />
              )}
            </>
          )}
        </>
      )}
    </div>
  )
}

function EstimationCotisations({ annee, revenuBrutSocial, resultat, avecStructures, parametresTenus, cipav, autresImpotsNonRendus, optam }: {
  annee: number
  // PAMC-010 (lib/aideOptamNonEstimee.ts) : la phrase de l'OPTAM, sous l'estimation d'un médecin de secteur 2 seulement, nulle sinon.
  optam: string | null
  // En centimes : la part « autres impôts » des échéances, rangée en BS, que DD ne rend pas (REL2035-Q1 (A)).
  autresImpotsNonRendus: number
  // Une profession de la CIPAV : ni prise en charge, ni contribution de 3,25 %, ni CURPS — des lignes qu'elle n'a pas, et
  // que la carte tait plutôt que de les montrer à zéro ; sa retraite, recouvrée aussi par l'Urssaf, suit.
  cipav: boolean
  revenuBrutSocial: number
  // Les paramètres des cotisations sont tenus (TNS-Q1, TNS-Q4) : l'année de la création et l'ACRE sont estimées, et se disent.
  parametresTenus: boolean
  // Des recettes en structures de soins sont saisies : leur prise en charge éventuelle n'est pas
  // estimée, et le dire seulement quand il y en a évite une réserve de plus sur tous les dossiers.
  avecStructures: boolean
  resultat: ReturnType<typeof estimerCotisationsUrssaf>
}) {
  return (
    <div style={{ marginTop: 14 }}>
      <strong>Cotisations Urssaf estimées sur les revenus {annee}</strong>
      {!resultat.disponible ? (
        <p className="muted" style={{ margin: '6px 0 0' }}>{resultat.motif}</p>
      ) : (
        <>
          <div className="table-scroll" style={{ marginTop: 8 }}>
            <table>
              <tbody>
                <tr>
                  <td>
                    Assiette : revenu brut social {euros(revenuBrutSocial)}, moins
                    {' '}{ABATTEMENT[natureAbattement(resultat.estimation)]} ({euros(resultat.estimation.abattement)})
                  </td>
                  <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{euros(resultat.estimation.assiette)}</td>
                </tr>
                <tr>
                  <td>CSG-CRDS, dont {euros(resultat.estimation.csgCrdsDeductible)} déductibles</td>
                  <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                    {euros(resultat.estimation.csgCrdsDeductible + resultat.estimation.csgCrdsNonDeductible)}
                  </td>
                </tr>
                <tr>
                  {cipav ? <td>Maladie-maternité</td> : (
                  <td>
                    Maladie-maternité {euros(resultat.estimation.maladie)}, moins la prise en charge par
                    l'Assurance maladie ({euros(resultat.estimation.priseEnChargeMaladie)})
                  </td>)}
                  <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                    {euros(resultat.estimation.maladie - resultat.estimation.priseEnChargeMaladie)}
                  </td>
                </tr>
                {!cipav && <tr>
                  <td>Contribution de 3,25 % (dépassements et activité non conventionnée)</td>
                  <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{euros(resultat.estimation.contributionAdditionnelle)}</td>
                </tr>}
                <tr>
                  <td>Indemnités journalières</td>
                  <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{euros(resultat.estimation.indemnitesJournalieres)}</td>
                </tr>
                <tr>
                  {/* La prise en charge des allocations familiales n'existe que pour un médecin de secteur 1 : la
                      nommer à zéro sur toutes les autres professions laisserait croire qu'elle y a été cherchée. */}
                  {resultat.estimation.priseEnChargeAllocationsFamiliales > 0 ? (
                    <td>
                      Allocations familiales {euros(resultat.estimation.allocationsFamiliales)}, moins la prise en charge
                      par l'Assurance maladie ({euros(resultat.estimation.priseEnChargeAllocationsFamiliales)})
                    </td>
                  ) : (
                    <td>Allocations familiales</td>
                  )}
                  <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                    {euros(resultat.estimation.allocationsFamiliales - resultat.estimation.priseEnChargeAllocationsFamiliales)}
                  </td>
                </tr>
                {!cipav && <tr>
                  <td>CURPS (unions régionales des professionnels de santé)</td>
                  <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{euros(resultat.estimation.curps)}</td>
                </tr>}
                <tr>
                  <td>Formation professionnelle</td>
                  <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{euros(resultat.estimation.formationProfessionnelle)}</td>
                </tr>
                <tr style={{ fontWeight: 600 }}>
                  <td>{cipav ? 'Total hors retraite' : 'Total à la charge du praticien'}</td>
                  <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{euros(resultat.estimation.total)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="muted" style={{ margin: '6px 0 0' }}>
            Cotisations définitives estimées comme le fait le simulateur de l'Urssaf, d'après les chiffres
            ci-dessus. {cipav
              ? 'Hors retraite, que l’Urssaf recouvre aussi pour la CIPAV et que la section suivante estime ; hors indemnités'
              : "Hors retraite (appelée par la caisse, pas par l'Urssaf), hors indemnités"}
            {' '}journalières perçues, {parametresTenus ? 'exonérations d’invalidité' : 'ACRE, exonérations'} et outre-mer
            {parametresTenus ? '' : `, activité supposée commencée avant ${annee}`}.
            {parametresTenus && resultat.estimation.plafondProratise < resultat.estimation.plafond && (
              ` Activité commencée en ${annee} : le plafond est proratisé à ${euros(resultat.estimation.plafondProratise)} pour la maladie et les allocations familiales${cipav ? '.' : ', et la CURPS n’est pas due.'}`
            )}
            {parametresTenus && resultat.estimation.acreAppliquee && (
              ' ACRE : l’exonération de début d’activité est déduite de la maladie, des indemnités journalières et des allocations familiales.'
            )}
            {' '}La régularisation est l'écart avec les cotisations provisionnelles appelées pour
            {' '}{annee}{REGULARISATION_DES_COTISATIONS_EXPORTEE
              ? ' : elle s’estime ci-dessous, sur les échéances que l’onglet Cotisations décrit, et seul l’avis de l’Urssaf la chiffre.'
              : " : seul l'avis de l'Urssaf la chiffre, les échéances de l'onglet Cotisations ne disant ni l'organisme qui les appelle ni l'année qu'elles paient."}
            {avecStructures && (
              ' La prise en charge ouverte par les recettes en structures de soins n’est pas estimée : ' +
              'le simulateur de l’Urssaf ne la calcule pas non plus, et l’estimation peut donc être plus haute ' +
              'que l’appel.'
            )}
          </p>
          {optam !== null && <p className="muted" style={{ margin: '6px 0 0' }}>{optam}</p>}
          {/* REL2035-Q1 (A), 28/11/2026 : le revenu brut social suit le renvoi (26) imprimé, qui rend BK et BV, pas BS ; la part
              « autres impôts » des échéances n'y est donc pas rendue, et c'est dit, seulement quand elle existe. */}
          {autresImpotsNonRendus !== 0 && (
            <p className="muted" style={{ margin: '6px 0 0' }}>
              La part « autres impôts » des échéances de {annee} (contribution à la formation professionnelle et CURPS,
              {' '}{euros(autresImpotsNonRendus / 100)}), rangée en BS, n’est pas rendue au revenu brut social : l’assiette suit le
              renvoi (26) de la notice, qui ne rend que BK et BV.
            </p>
          )}
        </>
      )}
    </div>
  )
}

// LA RETRAITE DES PROFESSIONS LIBÉRALES (ligne 27.1, RET-Q5 ; lib/retraiteAffichee.ts, lib/retraiteDesLiberaux.ts) : sous les
// cotisations de l'Urssaf, les quatre cotisations de la caisse de la profession, sur la MÊME entrée. Un refus du module
// (exercice sans barème, médecin qui n'a pas dit son cumul…) se dit à la place des chiffres, jamais zéro.
function EstimationRetraite({ profession, resultat, annee, totalUrssaf, motifSansEntree, cases, onCumul }: {
  profession: ProfessionLiberale | null
  // La retraite estimée par la carte, sur l'entrée de l'Urssaf ; nulle sans entrée.
  resultat: ResultatRetraite | null
  annee: number
  // Pour la CIPAV, ce que l'Urssaf appelle en tout, retraite comprise (en euros) ; nul sinon.
  totalUrssaf: number | null
  // Pas d'entrée (paramètres pas lus) : la retraite attend pour la même raison que l'Urssaf.
  motifSansEntree: string | null
  // Ce que l'écran sait du médecin (RET-Q2) : le cumul choisi ici tant que ses cases ne sont pas en base ; sinon, les cases
  // de l'exercice, que la carte des paramètres offre, et plus de choix ici.
  cases: CasesDeLaRetraite
  onCumul: (choix: CumulChoisi) => void
}) {
  const droite = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const
  // Une estimation se dit à l'euro dans toute la carte, comme l'Urssaf au-dessus : le banc de la démonstration du 03/12/2026
  // lisait « 3 803 € » à côté de « 7 778,00 € ».
  const enEuros = (centimes: number) => euros(centimes / 100)
  return (
    <section aria-label="Retraite" style={{ marginTop: 14 }}>
      <strong>{titreDeLaRetraite(profession, PROFESSIONS_CIPAV_PREVUES)}</strong>
      {demandeLeCumul(profession) && !cases.tenues && (
        <div className="field" style={{ marginTop: 8, maxWidth: 360 }}>
          <label htmlFor="cumul-emploi-retraite">Le médecin cumule-t-il sa retraite et son activité ?</label>
          <select id="cumul-emploi-retraite" value={cases.cumulChoisi} onChange={(e) => onCumul(e.target.value as CumulChoisi)} style={{ maxWidth: '100%' }}>
            <option value="non_renseigne">non renseigné</option>
            <option value="oui">oui</option>
            <option value="non">non</option>
          </select>
          <span className="muted" style={{ fontSize: '0.8rem' }}>Ce renseignement n’est pas enregistré : il se redit à chaque visite.</span>
        </div>
      )}
      {resultat === null || !resultat.disponible ? (
        <p className="muted" style={{ margin: '6px 0 0' }}>{resultat === null ? motifSansEntree : resultat.motif}</p>
      ) : (
        <>
          <div className="table-scroll" style={{ marginTop: 8 }}>
            <table>
              <tbody>
                {lignesDeLaRetraite(resultat.estimation, enEuros).map((l) => (
                  <tr key={l.cle} style={l.cle === 'total' ? { fontWeight: 600 } : undefined}>
                    <td>{l.libelle}</td>
                    <td style={droite}>{enEuros(l.centimes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {hypothesesDeLaRetraite(resultat.estimation, cumulDesCases(profession, cases)).map((h) => (
            <p key={h} className="muted" style={{ margin: '6px 0 0' }}>{h}</p>
          ))}
          {totalUrssaf !== null && (
            <p style={{ margin: '6px 0 0' }}>
              Avec les cotisations ci-dessus, l’Urssaf appelle {euros(totalUrssaf)} sur les revenus {annee}.
            </p>
          )}
          <p className="muted" style={{ margin: '6px 0 0' }}>{ceQueLEstimationNeFaitPas(PROFESSIONS_CIPAV_PREVUES)}</p>
        </>
      )}
      <p className="muted" style={{ margin: '6px 0 0' }}>{phraseDeLaCaisse(profession)}</p>
    </section>
  )
}

// LA RÉGULARISATION ESTIMÉE (ligne 27, TNS-Q2 ; lib/regularisationDesCotisations.ts) : les définitives ci-dessus, moins ce que
// l'Urssaf a appelé au titre de l'année, sa source dite ; ce qu'elle ne sait pas, dit à la place du chiffre.
function Regularisation({ resultat }: { resultat: RegularisationEstimee }) {
  const droite = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const
  return (
    <div style={{ marginTop: 14 }}>
      <strong>Régularisation estimée de {resultat.annee}</strong>
      {resultat.etat === 'inconnue' ? (
        <>
          <p className="muted" style={{ margin: '6px 0 4px' }}>Elle ne s’estime pas encore :</p>
          <ul style={{ margin: 0, paddingLeft: 20 }}>{resultat.manques.map((m) => <li key={m}>{typo(m)}</li>)}</ul>
        </>
      ) : (
        <>
          <div className="table-scroll" style={{ marginTop: 8 }}>
            <table>
              <tbody>
                <tr><td>Cotisations définitives estimées ci-dessus</td><td style={droite}>{euros(resultat.definitives)}</td></tr>
                <tr>
                  <td>
                    Appelées par l’Urssaf au titre de {resultat.annee} ({resultat.comptees.length} échéance{resultat.comptees.length > 1 ? 's' : ''}, provisionnelles ou acomptes
                    {resultat.partsDeLAnneeDAvant > 0 && `, hors ${euros(resultat.partsDeLAnneeDAvant)} de régularisation de ${resultat.annee - 1} qu’elles portaient`}
                    {resultat.partsDeLAnneeDAvant < 0 && `, trop-versé de ${resultat.annee - 1} imputé (${euros(-resultat.partsDeLAnneeDAvant)}) compris`})
                  </td>
                  <td style={droite}>{euros(resultat.appelees)}</td>
                </tr>
                <tr style={{ fontWeight: 600 }}>
                  <td>
                    {resultat.sens === 'due' ? `À payer en ${resultat.payableEn}`
                      : resultat.sens === 'remboursee' ? `À rembourser par l’Urssaf en ${resultat.payableEn}` : 'Aucune régularisation'}
                  </td>
                  <td style={droite}>{euros(Math.abs(resultat.regularisation))}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="muted" style={{ margin: '6px 0 0' }}>
            Source : les échéances de l’onglet Cotisations décrites « Urssaf, {resultat.annee}, provisionnelle » ou
            « acompte », leur montant appelé moins la part qui régularise l’année d’avant ; une régularisation d’une autre
            année n’y entre pas.
            {resultat.reserves.map((r) => ` ${r}`).join('')}
          </p>
        </>
      )}
    </div>
  )
}
