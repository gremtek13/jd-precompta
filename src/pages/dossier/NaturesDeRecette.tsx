import { useEffect, useRef, useState } from 'react'
import { typo } from '../../lib/typographie'
import { supabase } from '../../lib/supabase'
import { messageErreur } from '../../lib/messageErreur'
import { gesteDuCabinetCoupe } from '../../lib/coupureDuReseau'
import { useDerniereLecture } from '../../lib/derniereLecture'
import { useFocusApresGeste } from '../../lib/focusApresGeste'
import { AUCUNE_LIGNE_RETIREE } from '../../lib/versionLue'
import { lireLesNaturesDeRecette, type LectureDesNaturesDeRecette } from '../../lib/naturesDeRecetteLecture'
import {
  choixDesNatures, confirmationDuChoix, gesteDuChoix, LIBELLES_DES_NATURES, lignesDesNatures, messageDuGeste, naturesSansCategorie,
  phraseDeLaNatureTaxable, refusDuChoix, type ChoixDeNature, type LigneDesNatures,
} from '../../lib/naturesDeRecetteVue'
import {
  NATURE_TAXABLE, noteDeLaNatureTaxable, STATUT_SANS_OBJET, type StatutPourLaNatureTaxable,
} from '../../lib/franchiseDesRecettesTaxables'
import { lireLeStatutPourLaNatureTaxable } from '../../lib/franchiseDesRecettesTaxablesLecture'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'

// LA NATURE D'UNE CATÉGORIE DE RECETTE POUR LA FRANCHISE EN BASE (TVA3-Q1 (A), TVA4-Q1 (A) ; la migration
// `natures_de_recette_et_seuils_propres`, la préparée 39, PAS APPLIQUÉE), côté cabinet, sous la carte des catégories du dossier
// (onglet Informations). Montée sous `NATURES_ET_SEUILS_PROPRES_PREVUS` (ce composant reçoit le drapeau et, baissé, ne rend ni ne
// lit rien). Une liste des catégories de recette — du dossier et communes (une commune se marque pour ce dossier seul) —, chacune
// avec son choix : sans nature, exonérée, activité propre (avec la case « profession à seuils propres » seulement). Trois gestes —
// poser (une insertion qui lit sa ligne), changer (une mise à jour qui retient la nature lue et lit sa ligne), retirer (une
// suppression qui lit la ligne retirée) —, chacun sous le verrou `natureEnCours` posé avant le `try` et relâché après la
// relecture, son erreur lue et dite ; un choix refusé se dit avant le clic, sur la lecture entière ; aucun geste sur une lecture
// partielle. Aucune branche client. La règle et les mots : lib/naturesDeRecetteVue.ts.
// La nature « taxable » d'un dossier exonéré (TVACMP-Q1 (A), la préparée 43, en production depuis le 10/12/2026, 310) : sous `NATURE_TAXABLE_PREVUE`, que la
// carte passe (`taxablePrevue`). Levé, le statut de TVA du dossier se lit avec les natures, dans la même lecture
// (lib/franchiseDesRecettesTaxablesLecture.ts), et « taxable » s'offre dans un dossier exonéré, refusée ailleurs avec sa raison ;
// baissé, ni le statut ne se lit, ni « taxable » ne s'offre ou ne se dit — l'écran d'hier.

interface Props {
  dossierId: string
  /** Le drapeau de la migration (`NATURES_ET_SEUILS_PROPRES_PREVUS`), que la carte passe : baissé, rien ne se lit ni ne s'affiche. */
  prevus: boolean
  /** Le drapeau de la nature « taxable » (`NATURE_TAXABLE_PREVUE`, la préparée 43), que la carte passe : baissé, l'écran d'hier. */
  taxablePrevue: boolean
}

/** Ce que la liste lit : les natures et, le drapeau de « taxable » levé, le statut de TVA du dossier. */
interface LectureDeLaListe {
  natures: LectureDesNaturesDeRecette
  statut: StatutPourLaNatureTaxable
}

/** Les deux lectures, ensemble ; ne rejette jamais (chacune rend son motif). */
async function lireLaListe(dossierId: string, taxablePrevue: boolean): Promise<LectureDeLaListe> {
  const [natures, statut] = await Promise.all([
    lireLesNaturesDeRecette(dossierId, true),
    taxablePrevue ? lireLeStatutPourLaNatureTaxable(dossierId) : Promise.resolve(STATUT_SANS_OBJET),
  ])
  return { natures, statut }
}

export default function NaturesDeRecette(props: Props) {
  return props.prevus ? <ListeDesNatures key={props.dossierId} {...props} /> : null
}

function ListeDesNatures({ dossierId, taxablePrevue }: Props) {
  const [lecture, setLecture] = useState<LectureDeLaListe | null>(null)
  const [message, setMessage] = useState<{ genre: 'ok' | 'erreur'; texte: string } | null>(null)
  const natureEnCours = useRef(false)
  const [occupe, setOccupe] = useState(false)
  const commencer = useDerniereLecture()
  const conteneur = useFocusApresGeste<HTMLDivElement>(occupe)

  useEffect(() => {
    const courante = commencer()
    void lireLaListe(dossierId, taxablePrevue).then((l) => { if (courante()) setLecture(l) })
  }, [commencer, dossierId, taxablePrevue])

  async function relire() {
    const courante = commencer()
    const lue = await lireLaListe(dossierId, taxablePrevue)
    if (courante()) setLecture(lue)
  }

  const natures = lecture?.natures ?? null
  const lues = natures !== null && natures.dossierId === dossierId && natures.etat === 'lues' && natures.categories !== null
    ? { ...natures, categories: natures.categories } : null
  const statut = lecture?.statut ?? STATUT_SANS_OBJET

  async function choisir(ligne: LigneDesNatures, choisie: ChoixDeNature) {
    if (natureEnCours.current) return
    if (lues === null) return
    const actuelle = ligne.nature?.nature ?? null
    // Le refus de la garde, de la contrainte et de l'écran, redit sur la lecture entière, au moment du clic.
    const refus = refusDuChoix(dossierId, ligne.categorie, actuelle, choisie, lues.seuilsPropres !== null,
      new Set(lues.natures.map((n) => n.categorie_id)), statut)
    if (refus !== null) { setMessage({ genre: 'erreur', texte: refus }); return }
    if (!window.confirm(confirmationDuChoix(ligne.categorie, actuelle, choisie))) return
    const geste = gesteDuChoix(actuelle, choisie)
    natureEnCours.current = true
    setOccupe(true)
    setMessage(null)
    try {
      // Ni l'auteur ni la date de la pose : la base les tient (la garde) ; une nature changée est une pose nouvelle.
      const { data, error } = geste === 'poser'
        ? await supabase.from('natures_de_recette_pour_la_franchise')
          .insert({ dossier_id: dossierId, categorie_id: ligne.categorie.id, nature: choisie }).select('id').maybeSingle()
        : geste === 'changer'
          // La nature lue retenue : changée depuis, la base ne rend aucune ligne, et l'écran le dit.
          ? await supabase.from('natures_de_recette_pour_la_franchise')
            .update({ nature: choisie }).eq('id', ligne.nature!.id).eq('nature', actuelle!).select('id').maybeSingle()
          : await supabase.from('natures_de_recette_pour_la_franchise')
            .delete().eq('id', ligne.nature!.id).select('id').maybeSingle()
      const refusDeLaBase = error ?? (data === null
        ? (geste === 'retirer' ? AUCUNE_LIGNE_RETIREE : { message: 'la nature a changé depuis, ou la base a refusé de l’écrire' })
        : null)
      // Une réponse perdue n'est pas un refus : la base a pu écrire, la relecture qui suit le montre (relecture adverse du 12/12/2026).
      const participe = geste === 'retirer' ? 'retirée' : 'posée'
      setMessage(refusDeLaBase
        ? { genre: 'erreur', texte: gesteDuCabinetCoupe(refusDeLaBase, `la nature est peut-être ${participe}`)
          ?? `La nature n’est pas ${participe} : ${messageErreur(refusDeLaBase, 'refus de la base.')}` }
        : { genre: 'ok', texte: messageDuGeste(ligne.categorie, geste, choisie) })
      await relire()
    } finally {
      natureEnCours.current = false
      setOccupe(false)
    }
  }

  if (natures === null || natures.dossierId !== dossierId) {
    return <p className="muted" style={{ margin: '8px 0 0' }}>Chargement…</p>
  }
  if (natures.etat === 'absentes') return null
  if (lues === null) {
    return (
      <div style={{ marginTop: 14 }}>
        <BandeauLecturePartielle quoi="Les natures de recette" accord="lues"
          motif={natures.etat === 'illisibles' ? natures.motif : 'lecture incomplète'}
          consequence="Aucune nature ne se pose, ne se change ni ne se retire d’ici, et le point de la franchise de la Vue d’ensemble se tait." />
      </div>
    )
  }

  const lignes = lignesDesNatures(dossierId, lues.categories, lues.natures, lues.seuilsPropres !== null, statut)
  const orphelines = naturesSansCategorie(lues.categories, lues.natures)
  const noteTaxable = noteDeLaNatureTaxable(statut)

  return (
    <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--color-border)' }} aria-label="Natures de recette" ref={conteneur}>
      <h4 style={{ margin: '0 0 6px' }}>Natures de recette, pour la franchise en base</h4>
      <p className="muted" style={{ margin: '2px 0', fontSize: '0.85rem' }}>
        Pour un dossier en franchise en base : une catégorie « exonérée » sort ses recettes du cumul confronté aux seuils (art. 293 D,
        I du CGI) ; « activité propre » les juge aux seuils propres de l’art. 293 B, I bis, avec la case « profession à seuils
        propres » de l’onglet TVA. Une catégorie commune se marque pour ce dossier seul. Les ventes facturées et les écritures libres
        ne portent pas de catégorie : elles comptent avec les recettes sans nature.
        {lues.seuilsPropres === null ? typo(' La case « profession à seuils propres » n’est pas cochée : « activité propre » ne s’offre pas.') : ''}
        {phraseDeLaNatureTaxable(statut)}
      </p>
      {lignes.length === 0 ? (
        <p className="muted" style={{ margin: '4px 0' }}>Aucune catégorie de recette (compte de la classe 7) n’est lue pour ce dossier.</p>
      ) : (
        <ul style={{ margin: '4px 0', paddingLeft: 0, listStyle: 'none' }}>
          {lignes.map((l) => {
            const valeur: ChoixDeNature = l.nature?.nature ?? ''
            const id = `nature-${l.categorie.id}`
            return (
              <li key={l.categorie.id} style={{ margin: '4px 0', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <label htmlFor={id}>
                  {l.categorie.libelle}{l.categorie.compte_comptable === null ? '' : ` (${l.categorie.compte_comptable})`}
                  {l.categorie.dossier_id === null ? ' — commune' : ''}
                </label>
                <select id={id} value={valeur} disabled={occupe} style={{ maxWidth: '100%' }}
                  onChange={(e) => { void choisir(l, e.target.value as ChoixDeNature) }}>
                  {choixDesNatures(statut).map((choix) => (
                    <option key={choix} value={choix} disabled={choix !== valeur && (l.refus[choix] ?? null) !== null}
                      title={choix !== valeur ? l.refus[choix] ?? undefined : undefined}>
                      {LIBELLES_DES_NATURES[choix]}
                    </option>
                  ))}
                </select>
                {l.horsDesRecettes && (
                  <span className="muted">Cette catégorie n’est plus une recette : sa nature se retire, rien ne se pose.</span>
                )}
                {l.nature?.nature === NATURE_TAXABLE && noteTaxable !== null && <span className="muted">{noteTaxable}</span>}
              </li>
            )
          })}
        </ul>
      )}
      {orphelines.length > 0 && (
        <p className="muted" style={{ margin: '2px 0' }}>Une nature cite une catégorie que la lecture ne rend pas : relisez la page.</p>
      )}
      {message !== null && (message.genre === 'ok'
        ? <p role="status" style={{ margin: '4px 0' }} data-focus-apres-geste="">{message.texte}</p>
        : <p className="error-text" role="alert" data-focus-apres-geste="">{message.texte}</p>)}
    </div>
  )
}
