import { useEffect, useRef, useState } from 'react'
import { useExercicesValides } from '../../context/ExercicesValidesContext'
import {
  MODELE_DU_CABINET_PREVU,
  confirmationDeLApplication,
  modeleAUnDossier,
  texteDUnChangementDuModele,
  type LectureDuModele,
} from '../../lib/modeleDuCabinet'
import { appliquerPuisRelireLePlan, lireLeModeleDuCabinet, relireLePlanDuDossier } from '../../lib/modeleDuCabinetLecture'
import { gesteDuCabinetCoupe } from '../../lib/coupureDuReseau'
import type { LectureDuPlan } from '../../lib/planComptable'
import type { PlanLu } from '../../lib/planDepuisLaBalance'
import { lireLesComptesDuDossier } from '../../lib/comptesBancairesLecture'
import type { LectureDesComptes } from '../../lib/importParCompte'
import { lireLesComptesDesCategories, type LectureDesComptesDesCategories } from '../../lib/planDepuisLaBalanceLecture'

// « APPLIQUER LE MODÈLE DU CABINET » SUR LE PLAN D'UN DOSSIER EXISTANT (ligne 43, étape PC5b ; la règle et les mots :
// lib/modeleDuCabinet.ts, `modeleAUnDossier` ; le chemin de l'écriture est celui de « Nouveau dossier »,
// `appliquerLeModeleAuDossier`, que `appliquerPuisRelireLePlan` suit de la relecture du plan).
//
// DERRIÈRE `MODELE_DU_CABINET_PREVU`, baissé : la carte ne se rend pas et ne lit rien. Levée, elle lit le modèle du cabinet
// du dossier (une fois par cabinet) ; tant qu'il n'est pas lu, ou s'il est refusé, rompu ou partiel, elle le dit et n'offre
// aucun geste. Le refus se dit AVANT le clic (modèle vide, exercice validé, plan qui tient déjà le modèle), la
// confirmation NOMME le nombre de rôles que le modèle règle et chaque compte qui change, le clic passe l'application sous un
// verrou `useRef` relâché APRÈS la relecture du plan, que la page reçoit (`onPlanRelu`) ; le refus de la base (une écriture
// ou un à-nouveau au dossier, l'accès) se dit en clair. Le modèle ne se copie qu'une fois : rien ne le ré-applique à un plan
// qui le tient.
export default function ModeleDuCabinetDossierCarte({ dossierId, cabinetId, planLu, onPlanRelu }: {
  dossierId: string
  /** Le cabinet du dossier, tel que la page l'a lu (`null` : pas encore lu). */
  cabinetId: string | null
  planLu: PlanLu
  onPlanRelu: (dossierId: string, lecture: LectureDuPlan) => void
}) {
  const { anneesValidees } = useExercicesValides()
  // Le modèle lu, avec le cabinet pour lequel il l'a été : une réponse pour un autre cabinet ne se montre pas.
  const [modele, setModele] = useState<{ cabinetId: string; lecture: LectureDuModele } | null>(null)
  const [enCours, setEnCours] = useState(false)
  // Verrou d'exécution : posé avant le `try`, relâché dans le `finally`, après la relecture du plan.
  const applicationEnCours = useRef(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!MODELE_DU_CABINET_PREVU || cabinetId === null) return
    let annule = false
    void lireLeModeleDuCabinet(cabinetId).then((lu) => { if (!annule) setModele(lu) })
    return () => { annule = true }
  }, [cabinetId])
  // Les comptes bancaires du dossier, lus en entier (plan-comptable#1) : un compte du modèle qui tient le 512 propre de l'un d'eux
  // se refuse avant le clic ; illisibles, le geste se retient. Gardés avec le dossier lu : une réponse d'un autre ne se montre pas.
  const [comptesLus, setComptesLus] = useState<{ dossierId: string; lecture: LectureDesComptes } | null>(null)
  useEffect(() => {
    if (!MODELE_DU_CABINET_PREVU) return
    let annule = false
    void lireLesComptesDuDossier(dossierId).then((lecture) => { if (!annule) setComptesLus({ dossierId, lecture }) })
    return () => { annule = true }
  }, [dossierId])

  // Les comptes des catégories du dossier et des communes, lus en entier (R2-plan) : les indemnités kilométriques du modèle sur
  // l'un d'eux se refusent avant le clic (refus 10 de `regler_plan_du_dossier`) ; lus en partie, le geste se retient.
  const [categoriesLues, setCategoriesLues] = useState<LectureDesComptesDesCategories | null>(null)
  useEffect(() => {
    if (!MODELE_DU_CABINET_PREVU) return
    let annule = false
    void lireLesComptesDesCategories(dossierId).then((lecture) => { if (!annule) setCategoriesLues(lecture) })
    return () => { annule = true }
  }, [dossierId])

  if (!MODELE_DU_CABINET_PREVU) return null

  const lecture: LectureDuModele | null = cabinetId === null
    ? { modele: null, motif: 'le cabinet de ce dossier n’est pas connu' }
    : modele !== null && modele.cabinetId === cabinetId ? modele.lecture : null
  const categoriesDuDossier = categoriesLues !== null && categoriesLues.dossierId === dossierId ? categoriesLues : null
  const offre = modeleAUnDossier(lecture, planLu, anneesValidees.length > 0,
    comptesLus !== null && comptesLus.dossierId === dossierId ? comptesLus.lecture : null, categoriesDuDossier)

  async function appliquer() {
    if (offre.etat !== 'a_appliquer') return
    if (applicationEnCours.current) return
    applicationEnCours.current = true
    setEnCours(true)
    setErreur(null)
    setMessage(null)
    try {
      // jourd-3#2 (01/01/2027) : les comptes bancaires se relisent juste avant la confirmation — un compte créé depuis dans la
      // carte des comptes du même onglet, au 512 que règle le modèle, aurait laissé le geste s'offrir jusqu'au refus de la base.
      // Changés, l'offre se rejuge sur eux : un refus se dit à la place du bouton, rien ne part.
      const comptesRelus = await lireLesComptesDuDossier(dossierId)
      setComptesLus({ dossierId, lecture: comptesRelus })
      const offreRelue = modeleAUnDossier(lecture, planLu, anneesValidees.length > 0, comptesRelus, categoriesDuDossier)
      if (offreRelue.etat !== 'a_appliquer') return
      if (!window.confirm(confirmationDeLApplication(offreRelue.regles, offreRelue.changements))) return
      const issue = await appliquerPuisRelireLePlan(dossierId)
      if (!issue.applique) {
        // Une réponse perdue n'est pas un refus (relecture adverse du 12/12/2026) : la base a peut-être copié le modèle. Le plan
        // se relit avant que le verrou se relâche, et la page le reçoit — le geste ne reste pas offert sur le plan d'avant. Un
        // refus rendu, lui, n'a rien écrit : rien à relire.
        const coupe = gesteDuCabinetCoupe(issue.refus, 'le modèle est peut-être appliqué', 'le plan du dossier')
        if (coupe === null) { setErreur(issue.refus); return }
        const relu = await relireLePlanDuDossier(dossierId)
        if (relu.plan !== null) onPlanRelu(dossierId, relu)
        setErreur(coupe)
        return
      }
      if (issue.lecture.plan === null) {
        setErreur(`Le modèle a été appliqué, mais le plan n’a pas pu être relu (${issue.lecture.motif}) : rechargez la page avant d’ouvrir le dossier.`)
        return
      }
      onPlanRelu(dossierId, issue.lecture)
      setMessage(`Modèle appliqué et plan relu : ${issue.nombre > 1 ? `${issue.nombre} rôles copiés` : issue.nombre === 1 ? 'un rôle copié' : 'aucun rôle copié'}.`)
    } finally {
      applicationEnCours.current = false
      setEnCours(false)
    }
  }

  return (
    <div className="card" style={{ maxWidth: 640, marginTop: 20 }}>
      <h3 style={{ marginTop: 0 }}>Modèle de plan du cabinet</h3>
      <p className="muted" style={{ marginTop: -8 }}>
        Copie dans le plan de ce dossier les comptes que le cabinet donne à ses dossiers neufs. Le modèle ne se copie qu’une
        fois : ensuite, le dossier garde son propre plan.
      </p>
      {offre.etat === 'lecture' && <p className="muted">{offre.phrase}</p>}
      {offre.etat === 'refus' && <p className={lecture?.modele === null ? 'error-text' : 'muted'}>{offre.phrase}</p>}
      {offre.etat === 'a_appliquer' && (
        <>
          <p style={{ margin: '0 0 4px' }}>
            {`${offre.regles > 1 ? `${offre.regles} rôles s’écartent` : 'Un rôle s’écarte'} du plan de l’application ; ce que l’application du modèle change à ce dossier :`}
          </p>
          <ul style={{ margin: '0 0 8px', paddingLeft: 20, fontSize: '0.85rem' }}>
            {offre.changements.map((c) => <li key={c.role}>{texteDUnChangementDuModele(c)}</li>)}
          </ul>
          <button type="button" className="btn btn-primary btn-sm" onClick={appliquer} disabled={enCours}>
            {enCours ? 'Application…' : 'Appliquer le modèle du cabinet'}
          </button>
        </>
      )}
      {erreur && <p className="error-text">{erreur}</p>}
      {message && <p className="muted">{message}</p>}
    </div>
  )
}
