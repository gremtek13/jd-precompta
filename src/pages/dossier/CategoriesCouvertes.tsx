import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { messageErreur } from '../../lib/messageErreur'
import { gesteDuCabinetCoupe } from '../../lib/coupureDuReseau'
import { useDerniereLecture } from '../../lib/derniereLecture'
import { useFocusApresGeste } from '../../lib/focusApresGeste'
import { AUCUNE_LIGNE_RETIREE } from '../../lib/versionLue'
import { lireLesCategoriesCouvertes, type LectureDesCategoriesCouvertes } from '../../lib/categoriesCouvertesLecture'
import {
  attentionDuRenoncement, confirmationDeLaPoseDeLaMarque, confirmationDuRetraitDeLaMarque, lignesDeLaListe, marquesSansCategorie,
  type CategorieDeLaListe, type MarqueLue,
} from '../../lib/categoriesCouvertesVue'
import { refusDeLaPose } from '../../lib/categoriesCouvertesEnBase'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'

// LA MARQUE « COUVERT PAR LES 2 % » D'UNE CATÉGORIE DU DOSSIER (conception 67, § 6, point 2, MEDS3 ; MEDS1-Q9 (A)), côté cabinet,
// dans la section des déductions du médecin de l'onglet Clôture. Montée sous `CATEGORIES_COUVERTES_PREVUES` (levé avec la
// migration, la préparée 36, 304 ; ce composant reçoit le drapeau et, baissé, ne rend ni ne lit rien). La liste des
// catégories de dépense du dossier, chacune avec sa case ; les communes, dites sous le refus de la garde, sans case. Deux gestes —
// poser la marque (une insertion), la retirer (une suppression qui lit la ligne retirée) —, chacun sous le verrou `marqueEnCours`
// posé avant le `try` et relâché après la relecture, son erreur lue et dite ; aucun geste sur une lecture partielle. L'attention du
// renoncement (§ 130) se dit sous la liste quand l'option des 2 % est choisie pour l'année. La règle et les mots :
// lib/categoriesCouvertesVue.ts.

interface Props {
  dossierId: string
  annee: number
  /** L'option des 2 % de l'année, telle que la section l'a lue (nulle : non dite, ou aucune ligne). */
  option: boolean | null
  /** Le drapeau de la migration (`CATEGORIES_COUVERTES_PREVUES`), que la section passe : baissé, rien ne se lit ni ne s'affiche. */
  prevues: boolean
}

export default function CategoriesCouvertes(props: Props) {
  return props.prevues ? <ListeDesCategoriesCouvertes key={`${props.dossierId}:${props.annee}`} {...props} /> : null
}

function ListeDesCategoriesCouvertes({ dossierId, annee, option }: Props) {
  const [lecture, setLecture] = useState<LectureDesCategoriesCouvertes | null>(null)
  const [message, setMessage] = useState<{ genre: 'ok' | 'erreur'; texte: string } | null>(null)
  const marqueEnCours = useRef(false)
  const [occupe, setOccupe] = useState(false)
  const commencer = useDerniereLecture()
  const conteneur = useFocusApresGeste<HTMLDivElement>(occupe)

  useEffect(() => {
    const courante = commencer()
    void lireLesCategoriesCouvertes(dossierId, annee).then((l) => { if (courante()) setLecture(l) })
  }, [commencer, dossierId, annee])

  async function relire() {
    const courante = commencer()
    const lue = await lireLesCategoriesCouvertes(dossierId, annee)
    if (courante()) setLecture(lue)
  }

  const lues = lecture !== null && lecture.dossierId === dossierId && lecture.annee === annee && lecture.etat === 'lues' ? lecture : null

  async function poser(categorie: CategorieDeLaListe) {
    if (marqueEnCours.current) return
    if (lues === null) return
    // Le refus de la garde, redit sur la lecture entière, au moment du clic.
    if (refusDeLaPose(dossierId, categorie, new Set(lues.marques.map((m) => m.categorie_id))) !== null) return
    if (!window.confirm(confirmationDeLaPoseDeLaMarque(categorie))) return
    marqueEnCours.current = true
    setOccupe(true)
    setMessage(null)
    try {
      // Ni l'auteur ni la date de la pose : la base les tient (la garde).
      const { error } = await supabase.from('categories_couvertes_par_les_2_pourcent')
        .insert({ dossier_id: dossierId, categorie_id: categorie.id })
      setMessage(error
        ? { genre: 'erreur', texte: gesteDuCabinetCoupe(error, 'la marque est peut-être posée')
          ?? `La marque n’est pas posée : ${messageErreur(error, 'refus de la base.')}` }
        : { genre: 'ok', texte: `« ${categorie.libelle} » est marquée couvert par les 2 %.` })
      await relire()
    } finally {
      marqueEnCours.current = false
      setOccupe(false)
    }
  }

  async function retirer(categorie: CategorieDeLaListe, marque: MarqueLue) {
    if (marqueEnCours.current) return
    if (lues === null) return
    if (!window.confirm(confirmationDuRetraitDeLaMarque(categorie))) return
    marqueEnCours.current = true
    setOccupe(true)
    setMessage(null)
    try {
      const { data, error } = await supabase.from('categories_couvertes_par_les_2_pourcent')
        .delete().eq('id', marque.id).select('id').maybeSingle()
      const refus = error ?? (data === null ? AUCUNE_LIGNE_RETIREE : null)
      setMessage(refus
        ? { genre: 'erreur', texte: gesteDuCabinetCoupe(refus, 'la marque est peut-être retirée')
          ?? `La marque n’est pas retirée : ${messageErreur(refus, 'refus de la base.')}` }
        : { genre: 'ok', texte: `La marque « couvert par les 2 % » de « ${categorie.libelle} » est retirée.` })
      await relire()
    } finally {
      marqueEnCours.current = false
      setOccupe(false)
    }
  }

  if (lecture === null || lecture.dossierId !== dossierId || lecture.annee !== annee) {
    return <p className="muted" style={{ margin: '8px 0 0' }}>Chargement…</p>
  }
  if (lecture.etat === 'absentes') return null
  if (lecture.etat === 'illisibles' || lues === null) {
    return (
      <div style={{ marginTop: 8 }}>
        <BandeauLecturePartielle quoi="Les catégories couvertes par les 2 %" accord="lues"
          motif={lecture.etat === 'illisibles' ? lecture.motif : 'lecture incomplète'}
          consequence="Aucune marque ne se pose ni ne se retire d’ici." />
      </div>
    )
  }

  const lignes = lignesDeLaListe(dossierId, lues.categories, lues.marques)
  const orphelines = marquesSansCategorie(lues.categories, lues.marques)
  const attention = lues.depenses.etat === 'lues' ? attentionDuRenoncement(annee, option, lues.marques, lues.depenses.depenses) : null

  return (
    <div style={{ marginTop: 12 }} aria-label="Catégories couvertes par les 2 %" ref={conteneur}>
      <p style={{ margin: '4px 0' }}><strong>Catégories couvertes par les 2 %</strong></p>
      <p className="muted" style={{ margin: '2px 0' }}>
        Marquez les catégories de dépense du dossier qui rangent des frais que couvre la déduction forfaitaire de 2 % (représentation,
        réception, prospection, cadeaux, travaux de recherche, blanchissage, petits déplacements ; BOI-BNC-SECT-40, § 120). La marque
        vaut pour toutes les années ouvertes.
      </p>
      {lignes.length === 0 ? (
        <p className="muted" style={{ margin: '4px 0' }}>Aucune catégorie de dépense (compte de la classe 6) n’est lue pour ce dossier.</p>
      ) : (
        <ul style={{ margin: '4px 0', paddingLeft: 0, listStyle: 'none' }}>
          {lignes.map((l) => (
            <li key={l.categorie.id} style={{ margin: '2px 0' }}>
              {l.geste === null ? (
                <span className="muted">
                  {l.categorie.libelle}{l.categorie.compte_comptable === null ? '' : ` (${l.categorie.compte_comptable})`} — {l.refus}
                </span>
              ) : (
                <label style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <input type="checkbox" checked={l.geste === 'retirer'} disabled={occupe}
                    onChange={() => { void (l.geste === 'retirer' ? retirer(l.categorie, l.marque) : poser(l.categorie)) }} />
                  {l.categorie.libelle}{l.categorie.compte_comptable === null ? '' : ` (${l.categorie.compte_comptable})`} : couvert par les 2 %
                </label>
              )}
            </li>
          ))}
        </ul>
      )}
      {orphelines.length > 0 && (
        <p className="muted" style={{ margin: '2px 0' }}>
          Une marque cite une catégorie que la lecture ne rend pas : relisez la page.
        </p>
      )}
      {lues.depenses.etat === 'illisibles' ? (
        <p className="muted" style={{ margin: '4px 0' }} data-attention-du-renoncement="">
          Les dépenses de {annee} ne sont pas lues en entier ({lues.depenses.motif}) : le renoncement à l’option ne se juge pas.
        </p>
      ) : attention !== null && (
        <p className="error-text" style={{ margin: '4px 0' }} data-attention-du-renoncement="">Attention : {attention}</p>
      )}
      {message !== null && (message.genre === 'ok'
        ? <p role="status" style={{ margin: '4px 0' }} data-focus-apres-geste="">{message.texte}</p>
        : <p className="error-text" role="alert" data-focus-apres-geste="">{message.texte}</p>)}
    </div>
  )
}
