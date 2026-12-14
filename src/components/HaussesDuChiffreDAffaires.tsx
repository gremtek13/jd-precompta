import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { aujourdHuiAParis } from '../lib/format'
import {
  BOUTON_CALCULER_LES_SUIVANTS_DE_LA_HAUSSE, HAUSSE_DU_CHIFFRE_D_AFFAIRES_PREVUE, LIBELLE_OUVRIR_LA_VUE_D_ENSEMBLE,
  PLAFOND_DU_TABLEAU_DE_BORD, SEUILS_ILLISIBLES, TITRE_DU_TABLEAU_DE_BORD, alerteAVoir, phraseDesIllisibles, phraseDesNonCalcules,
  phraseDuTableauDeBord, phraseDuTitre, prochainLotDeLaHausse, type HausseJugee, type SeuilsDeLAlerte,
} from '../lib/hausseDuChiffreDAffaires'
import { lireLaHausseDuDossier, lireLesSeuilsDesDossiers, type DossierDeLaHausse } from '../lib/hausseDuChiffreDAffairesLecture'
import { TITRE_MON_CABINET } from '../lib/dossierDuCabinet'
import { useDerniereLecture } from '../lib/derniereLecture'

// LES DOSSIERS DONT LE CHIFFRE D'AFFAIRES ATTEINT L'UN DE LEURS SEUILS — À LA HAUSSE OU À LA BAISSE —, SUR LE TABLEAU DE BORD DU
// CABINET (la demande du cabinet du 15/11/2026 ; ses réponses du 16/11/2026, dont CA-Q4 (A) : tout le cabinet du dossier ; la
// conception : docs/conceptions/52-alerte-hausse-du-chiffre-d-affaires.md, § 4). Le pendant, pour les dossiers que le compte
// suit, de l'alerte de la Vue d'ensemble — le même jugement (lib/hausseDuChiffreDAffaires.ts), sur la même lecture
// (lib/hausseDuChiffreDAffairesLecture.ts, `lireLaHausseDuDossier`) : les seuils d'abord, d'une lecture ; puis, pour les seuls
// dossiers qui en ont un, l'un après l'autre, au plus `PLAFOND_DU_TABLEAU_DE_BORD`, et ce qui reste se dit ; « Calculer
// les suivants » lit le lot suivant (CA-DIX-Q1 (A), 14/12/2026, comme la carte de la réception). Une ligne par alerte
// que personne n'a marquée vue avec le client, qui MÈNE à la Vue d'ensemble de son dossier, où se pose la marque : rien ne
// s'écrit d'ici, aucune fenêtre ne s'ouvre (le tableau de bord est une grille). Rien avant le retour des lectures ; rien quand
// rien n'attend le cabinet ; une lecture ratée, une ligne discrète — jamais le silence qu'on prendrait pour « aucune alerte ».
// Le drapeau `HAUSSE_DU_CHIFFRE_D_AFFAIRES_PREVUE` baissé, rien ne se rend et rien ne se lit.

export type DossierDuTableauDeBord = DossierDeLaHausse & { nom: string; archive?: boolean }

type Alerte = { dossier: DossierDuTableauDeBord; hausse: HausseJugee }
// `calcules` : les dossiers déjà lus pour CETTE clé, d'où part le lot suivant (CA-DIX-Q1 (A)) ; `seuils`, lus une fois.
type Releve =
  | { etat: 'illisible'; motif: string }
  | {
    etat: 'lu'; seuils: ReadonlyMap<string, SeuilsDeLAlerte>; calcules: ReadonlySet<string>; alertes: Alerte[]; illisibles: number
    nonCalcules: number
  }
type ReleveLu = Extract<Releve, { etat: 'lu' }>

/** Calcule un lot de dossiers, l'un après l'autre, et l'ajoute à ce qui est déjà lu. `null` si la lecture n'est plus la dernière. */
async function calculerUnLot(
  dossiers: readonly DossierDuTableauDeBord[], seuils: ReadonlyMap<string, SeuilsDeLAlerte>, deja: ReleveLu | null,
  courante: () => boolean,
): Promise<ReleveLu | null> {
  const calcules = new Set(deja?.calcules ?? [])
  const { aCalculer, nonCalcules } = prochainLotDeLaHausse(dossiers, seuils, calcules, PLAFOND_DU_TABLEAU_DE_BORD)
  const aujourdHui = aujourdHuiAParis()
  const alertes = [...(deja?.alertes ?? [])]
  let illisibles = deja?.illisibles ?? 0
  // L'un après l'autre : chaque dossier lit ses collections entières, et le tableau de bord n'en lance pas dix à la fois.
  for (const dossier of aCalculer) {
    const { lecture } = await lireLaHausseDuDossier(dossier, aujourdHui)
    if (!courante()) return null
    calcules.add(dossier.id)
    if (lecture.etat === 'illisible') illisibles += 1
    else if (alerteAVoir(lecture.hausse)) alertes.push({ dossier, hausse: lecture.hausse })
  }
  // Les alertes dans l'ordre de la liste, quel que soit le lot qui les a lues.
  const rang = new Map(dossiers.map((d, i) => [d.id, i]))
  alertes.sort((x, y) => (rang.get(x.dossier.id) ?? 0) - (rang.get(y.dossier.id) ?? 0))
  return { etat: 'lu', seuils, calcules, alertes, illisibles, nonCalcules }
}

export default function HaussesDuChiffreDAffaires({ dossiers, dossiersDuCabinet, cle, className }: {
  dossiers: readonly DossierDuTableauDeBord[]
  dossiersDuCabinet: ReadonlySet<string>
  // La clé de la lecture : le compte connecté, quand la liste des dossiers est revenue ; nulle, rien ne se lit.
  cle: string | null
  className?: string
}) {
  const racine = useId()
  const commencer = useDerniereLecture()
  const [lu, setLu] = useState<{ cle: string; releve: Releve } | null>(null)
  const [enCalcul, setEnCalcul] = useState(false)
  const calculEnCours = useRef(false)
  // Les dossiers lus ne changent qu'avec leur liste : la clé de la lecture les porte, pour qu'une liste relue relise.
  const cleComplete = cle === null ? null : `${cle}|${dossiers.map((d) => `${d.id}:${d.assujetti_tva}:${d.mode_comptable}`).join(',')}`

  /** Les seuils d'abord, d'une lecture ; puis le premier lot. Ne rejette jamais. */
  async function lireLesAlertes(cleLue: string) {
    const courante = commencer()
    const seuils = await lireLesSeuilsDesDossiers()
    if (!courante()) return
    if (seuils.etat === 'illisible') {
      setLu({ cle: cleLue, releve: { etat: 'illisible', motif: seuils.motif } })
      return
    }
    const releve = await calculerUnLot(dossiers, seuils.seuils, null, courante)
    if (!courante()) return
    if (releve !== null) setLu({ cle: cleLue, releve })
  }

  useEffect(() => {
    if (!HAUSSE_DU_CHIFFRE_D_AFFAIRES_PREVUE || cleComplete === null) return
    void lireLesAlertes(cleComplete)
    // `dossiers` est dans la clé complète, qui seule décide de relire : une liste relue à l'identique ne relit rien.
  }, [cleComplete])

  const releve: Releve | null = lu !== null && lu.cle === cleComplete ? lu.releve : null

  // CA-DIX-Q1 (A) : le lot suivant, au clic, comme la carte de la réception ; rien ne s'écrit en base.
  async function calculerLesSuivants() {
    if (calculEnCours.current || releve === null || releve.etat !== 'lu' || cleComplete === null) return
    calculEnCours.current = true
    setEnCalcul(true)
    const courante = commencer()
    try {
      const suite = await calculerUnLot(dossiers, releve.seuils, releve, courante)
      if (suite !== null && courante()) setLu({ cle: cleComplete, releve: suite })
    } finally {
      calculEnCours.current = false
      setEnCalcul(false)
    }
  }

  if (!HAUSSE_DU_CHIFFRE_D_AFFAIRES_PREVUE || cleComplete === null || releve === null) return null
  const classes = (suite: string) => `avis-rib ribs-a-confirmer${suite}${className ? ` ${className}` : ''}`
  if (releve.etat === 'illisible') {
    return (
      <section className={classes(' avis-rib-discret')} aria-label={TITRE_DU_TABLEAU_DE_BORD}>
        <p className="avis-rib-phrase muted" title={releve.motif}>{SEUILS_ILLISIBLES}</p>
      </section>
    )
  }
  const { alertes, illisibles, nonCalcules } = releve
  if (alertes.length === 0 && illisibles === 0 && nonCalcules === 0) return null
  const titre = `${racine}-titre`
  return (
    <section className={classes(alertes.length > 0 ? ' avis-rib-attente' : ' avis-rib-discret')} aria-labelledby={titre}>
      {alertes.length > 0 && <span className="check-dot check-attention" aria-hidden="true" />}
      <div className="avis-rib-corps">
        <p id={titre} className="avis-rib-phrase">{alertes.length > 0 ? phraseDuTitre(alertes.length) : TITRE_DU_TABLEAU_DE_BORD}</p>
        {alertes.length > 0 && (
          <ul className="ribs-a-confirmer-lignes">
            {alertes.map(({ dossier, hausse }) => (
              <li key={dossier.id} className="ribs-a-confirmer-ligne">
                <span className="ribs-a-confirmer-qui">
                  <span id={`${racine}-${dossier.id}`} className="ribs-a-confirmer-nom">{dossier.nom}</span>
                  {dossiersDuCabinet.has(dossier.id) && <span className="badge badge-neutral">{TITRE_MON_CABINET}</span>}
                </span>
                <span className="ribs-a-confirmer-avis">{phraseDuTableauDeBord(hausse)}</span>
                <Link to={`/dossiers/${dossier.id}/checklist`} className="btn btn-outline btn-sm" aria-describedby={`${racine}-${dossier.id}`}>
                  {LIBELLE_OUVRIR_LA_VUE_D_ENSEMBLE}
                </Link>
              </li>
            ))}
          </ul>
        )}
        {illisibles > 0 && <p className="avis-rib-texte muted">{phraseDesIllisibles(illisibles)}</p>}
        {nonCalcules > 0 && (
          <div className="field-row" style={{ flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <p className="avis-rib-texte muted" style={{ margin: 0 }}>{phraseDesNonCalcules(nonCalcules, PLAFOND_DU_TABLEAU_DE_BORD)}</p>
            <button
              type="button" className="btn btn-outline btn-sm" disabled={enCalcul} aria-busy={enCalcul}
              onClick={() => { void calculerLesSuivants() }}
            >
              {BOUTON_CALCULER_LES_SUIVANTS_DE_LA_HAUSSE}
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
