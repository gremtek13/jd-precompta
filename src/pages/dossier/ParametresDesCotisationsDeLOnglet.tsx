import { useCallback, useEffect, useState } from 'react'
import { PARAMETRES_DES_COTISATIONS_EXPORTES, type LectureDesParametres } from '../../lib/parametresDesCotisations'
import { lireLesParametresDesCotisations } from '../../lib/parametresDesCotisationsLecture'
import { lireLaProfessionDeLExercice, type LectureDeLaProfession } from '../../lib/professionDeLExerciceLecture'
import { useDerniereLecture } from '../../lib/derniereLecture'
import ParametresDesCotisationsCard from './ParametresDesCotisationsCard'

// LA CARTE DES PARAMÈTRES DES COTISATIONS DANS L'ONGLET COTISATIONS (COT-DEBUT-Q1 (A), réponse du cabinet du 18/12/2026). Le début
// d'activité et l'ACRE ne se disaient qu'au volet social de Clôture, monté pour un exercice qui a sa 2035 : un dossier neuf, sans
// pièce ni relevé, n'avait aucun endroit où les dire, et le point « Début d'activité non dit » de la Vue d'ensemble menait à un
// onglet qui ne les portait pas. La MÊME carte (ParametresDesCotisationsCard : sa lecture, sa saisie, son écriture par
// `enregistrer_parametres_des_cotisations` seule, ses refus) se monte ici, montée même sans 2035 ; cet emballage ne fait que lire ce
// qu'elle reçoit au volet social — les paramètres du dossier, et la profession de l'exercice, qui décide des cases d'un médecin ou
// d'un dentiste. Les deux lectures ne rejettent jamais ; chacune gardée avec ce qu'elle a lu (l'onglet ne se remonte pas d'un
// dossier à l'autre).

export default function ParametresDesCotisationsDeLOnglet({ dossierId, annee, exerciceValide }: {
  dossierId: string
  /** L'exercice de l'ACRE et du taux dentiste ; le début d'activité est celui du dossier. */
  annee: number
  exerciceValide: boolean
}) {
  const commencerRelire = useDerniereLecture()
  const [parametres, setParametres] = useState<LectureDesParametres | null>(null)
  const [profession, setProfession] = useState<{ dossierId: string; annee: number; lue: LectureDeLaProfession } | null>(null)

  const relire = useCallback(async () => {
    const courante = commencerRelire()
    const lue = await lireLesParametresDesCotisations(dossierId)
    if (!courante()) return
    setParametres(lue)
  }, [dossierId, commencerRelire])

  useEffect(() => {
    if (!PARAMETRES_DES_COTISATIONS_EXPORTES) return
    void relire()
  }, [relire])

  useEffect(() => {
    if (!PARAMETRES_DES_COTISATIONS_EXPORTES) return
    let annule = false
    void lireLaProfessionDeLExercice(dossierId, annee).then((lue) => { if (!annule) setProfession({ dossierId, annee, lue }) })
    return () => { annule = true }
  }, [dossierId, annee])

  if (!PARAMETRES_DES_COTISATIONS_EXPORTES) return null
  const lecture = parametres !== null && parametres.dossierId === dossierId ? parametres : null
  const professionLue = profession !== null && profession.dossierId === dossierId && profession.annee === annee ? profession.lue : null

  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <h3 style={{ marginTop: 0 }}>Début d’activité et ACRE</h3>
      {professionLue === null ? (
        <p className="muted" style={{ margin: 0 }}>Chargement…</p>
      ) : (
        <>
          {professionLue.etat === 'illisible' && (
            <p className="muted" style={{ margin: 0 }}>
              La profession de {annee} n’a pas été lue ({professionLue.motif}) : les cases d’un médecin ou d’un dentiste ne
              s’offrent ici que si elles sont déjà dites ; le volet social de Clôture les offre.
            </p>
          )}
          <ParametresDesCotisationsCard dossierId={dossierId} annee={annee} lecture={lecture}
            profession={professionLue.etat === 'lue' ? professionLue.profession : null} exerciceValide={exerciceValide}
            onRelire={relire} />
        </>
      )}
    </div>
  )
}
