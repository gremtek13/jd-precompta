import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Widget from './widgets/Widget'
import { useModulesOuverts } from '../context/ModulesOuverts'
import { TITRE_MON_CABINET } from '../lib/dossierDuCabinet'
import { useDerniereLecture } from '../lib/derniereLecture'
import { lireLEtatDuDossier, type LectureDeLEtat, type LectureRevenue } from '../lib/etatFactureElectroniqueLecture'
import { aujourdHuiAParis } from '../lib/format'
import { estOuvert } from '../lib/modulesDuCabinet'
import {
  BOUTON_CALCULER_LES_SUIVANTS, BOUTON_EXPORTER, BOUTON_RELIRE_LES_ILLISIBLES, LECTURES_SIMULTANEES, LIBELLES_DES_ETATS, PASTILLES_DES_ETATS,
  PLAFOND_DE_LA_RECEPTION, RAPPEL_DE_L_OBLIGATION, RECEPTION_DES_DOSSIERS_OFFERTE, TITRE_DE_LA_RECEPTION, csvDeLaReception,
  compteDesNonCalcules, decompteDeLaReception, illisiblesARelire, lignesDeLaReception, nomDuFichierDeLaReception, ongletDeLaLigne, phraseDuDecompte,
  phraseDesIllisibles, phraseDuProchainLot, prochainLot, type DossierDeLaReception,
} from '../lib/receptionDesDossiers'
import { creerReservoir } from '../lib/reservoir'
import { telechargerLeTexte } from '../lib/telechargement'

// « FACTURE ÉLECTRONIQUE : OÙ EN SONT VOS DOSSIERS », LA CARTE DU TABLEAU DE BORD DU CABINET (FE-013 ; le jugement et les mots
// dans lib/receptionDesDossiers.ts). Elle reçoit du tableau de bord la liste des dossiers que le cabinet ouvre au compte — la
// liste revenue EN ENTIER, sinon `cle` est nulle et rien ne se lit —, puis lit l'état de chacun par la lecture de l'encart de la
// Vue d'ensemble (`lireLEtatDuDossier`, une ligne rendue par dossier, jamais un secret) : au plus `PLAFOND_DE_LA_RECEPTION` à
// l'ouverture, par trois à la fois (lib/reservoir.ts), puis autant à chaque clic sur « Calculer les suivants ». Seul le dernier
// lot parti écrit (`useDerniereLecture`) ; une liste relue repart de zéro.
//
// L'obligation de recevoir est au SOCLE (OPT3-Q2 (A)) : la carte se montre à tout cabinet. Une ligne MÈNE à l'onglet du dossier
// où le geste se fait (Justificatifs, sous le module « Facture électronique ») ou à sa Vue d'ensemble ; aucune fenêtre ne s'ouvre
// d'ici (la grille `.bento` est un conteneur). Rien ne s'écrit en base.

type Lu = { cle: string; lectures: ReadonlyMap<string, LectureRevenue> }

export default function ReceptionDesDossiers({ dossiers, dossiersDuCabinet, cle, className }: {
  dossiers: readonly DossierDeLaReception[]
  dossiersDuCabinet: ReadonlySet<string>
  // La clé de la lecture : le compte connecté, quand la liste des dossiers est revenue en entier ; nulle, rien ne se lit.
  cle: string | null
  className?: string
}) {
  const { ouverts } = useModulesOuverts()
  const moduleOuvert = estOuvert('facture_electronique', ouverts)
  const commencer = useDerniereLecture()
  const [lu, setLu] = useState<Lu | null>(null)
  // Les dossiers d'un lot parti et pas encore revenu (« Calculer les suivants ») : « Lecture en cours » sur leur ligne.
  const [enVol, setEnVol] = useState<ReadonlySet<string>>(() => new Set())
  const calculEnCours = useRef(false)
  // Les dossiers lus ne changent qu'avec leur liste : la clé de la lecture les porte, pour qu'une liste relue relise.
  const cleComplete = cle === null ? null : `${cle}|${dossiers.map((d) => d.id).join(',')}`

  /** Lit l'état des dossiers `ids` et les ajoute à ce qui est déjà lu pour CETTE clé. Ne rejette jamais. */
  async function lireUnLot(cleLue: string, ids: readonly string[], deja: ReadonlyMap<string, LectureRevenue>) {
    const courante = commencer()
    const reservoir = creerReservoir(LECTURES_SIMULTANEES)
    const lues = await Promise.all(ids.map((id) => reservoir.executer(() => lireLEtatDuDossier(id))))
    if (!courante()) return
    const lectures = new Map(deja)
    ids.forEach((id, i) => lectures.set(id, lues[i]))
    setLu({ cle: cleLue, lectures })
  }

  useEffect(() => {
    if (!RECEPTION_DES_DOSSIERS_OFFERTE || cleComplete === null) return
    void lireUnLot(cleComplete, prochainLot(dossiers, new Set(), PLAFOND_DE_LA_RECEPTION).map((d) => d.id), new Map())
    // `dossiers` est dans la clé complète, qui seule décide de relire : une liste relue à l'identique ne relit rien.
  }, [cleComplete])

  const luIci = lu !== null && lu.cle === cleComplete ? lu : null

  // « Calculer les suivants » et « Relire les illisibles » partagent le verrou : un seul lot à la fois.
  async function lireSousVerrou(choisir: (lues: ReadonlyMap<string, LectureRevenue>) => string[]) {
    if (calculEnCours.current || luIci === null || cleComplete === null) return
    calculEnCours.current = true
    try {
      const ids = choisir(luIci.lectures)
      if (ids.length === 0) return
      setEnVol(new Set(ids))
      await lireUnLot(cleComplete, ids, luIci.lectures)
    } finally {
      calculEnCours.current = false
      setEnVol(new Set())
    }
  }

  const calculerLesSuivants = () =>
    lireSousVerrou((lues) => prochainLot(dossiers, new Set(lues.keys()), PLAFOND_DE_LA_RECEPTION).map((d) => d.id))
  const relireLesIllisibles = () =>
    lireSousVerrou((lues) => illisiblesARelire(dossiers, lues, PLAFOND_DE_LA_RECEPTION).map((d) => d.id))

  if (!RECEPTION_DES_DOSSIERS_OFFERTE || cleComplete === null) return null
  const classe = `span-12${className ? ` ${className}` : ''}`

  // Rien avant le retour du premier lot : un squelette, ni état ni décompte.
  if (luIci === null) {
    return (
      <Widget className={classe} titre={TITRE_DE_LA_RECEPTION} sousTitre={RAPPEL_DE_L_OBLIGATION} plein>
        <div aria-busy="true" aria-label="Lecture de l’état des dossiers" style={{ padding: '4px 20px 16px' }}>
          <div className="skeleton skeleton-ligne" />
          <div className="skeleton skeleton-ligne" />
          <div className="skeleton skeleton-ligne" />
        </div>
      </Widget>
    )
  }

  const aujourdhui = aujourdHuiAParis()
  const lectures = new Map<string, LectureDeLEtat>(luIci.lectures)
  for (const id of enVol) lectures.set(id, { etat: 'en_cours' })
  const lignes = lignesDeLaReception(dossiers, lectures, aujourdhui)
  const decompte = decompteDeLaReception(lignes)
  // Les dossiers non calculés ne se listent pas un par un : une ligne les compte (plus bas). Les lignes listées sont celles d'un
  // dossier lu ou en cours de lecture ; l'export porte la liste entière.
  const listees = lignes.filter((l) => l.etat !== 'non_calcule')
  const nonCalcules = lignes.length - listees.length
  const occupe = enVol.size > 0
  const illisibles = listees.filter((l) => l.etat === 'illisible').length

  return (
    <Widget
      className={classe} titre={TITRE_DE_LA_RECEPTION} sousTitre={phraseDuDecompte(decompte)} plein
      action={(
        <button
          type="button" className="btn btn-outline btn-sm" disabled={occupe}
          onClick={() => telechargerLeTexte(nomDuFichierDeLaReception(aujourdhui), csvDeLaReception(lignes))}
        >
          {BOUTON_EXPORTER}
        </button>
      )}
    >
      <p className="muted" style={{ margin: 0, padding: '0 20px 8px', fontSize: '0.85rem' }}>{RAPPEL_DE_L_OBLIGATION}</p>
      {listees.length > 0 && (
        <div className="liste-priorites">
          {listees.map((l) => (
            <Link key={l.dossier.id} to={`/dossiers/${l.dossier.id}/${ongletDeLaLigne(l.etat, moduleOuvert)}`} className="ligne-priorite">
              <span className={PASTILLES_DES_ETATS[l.etat]} aria-hidden="true" />
              <div className="ligne-priorite-corps">
                <div className="ligne-priorite-nom">{l.dossier.nom}</div>
                <div className="ligne-priorite-raisons">
                  <span className="ligne-priorite-etat" title={l.motif ?? undefined}>{LIBELLES_DES_ETATS[l.etat]}</span>
                  {dossiersDuCabinet.has(l.dossier.id) && <span className="badge badge-neutral">{TITRE_MON_CABINET}</span>}
                  {l.precision && <span className="muted ligne-priorite-etat">{l.precision}</span>}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
      {illisibles > 0 && (
        <div className="reception-illisibles" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '10px 20px 0' }}>
          <span className={PASTILLES_DES_ETATS.illisible} aria-hidden="true" />
          <span className="muted">{phraseDesIllisibles(illisibles, PLAFOND_DE_LA_RECEPTION)}</span>
          <button type="button" className="btn btn-outline btn-sm" disabled={occupe} onClick={() => { void relireLesIllisibles() }}>
            {BOUTON_RELIRE_LES_ILLISIBLES}
          </button>
        </div>
      )}
      {nonCalcules > 0 && (
        <div className="reception-non-calcules" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '10px 20px 16px' }}>
          <span className={PASTILLES_DES_ETATS.non_calcule} aria-hidden="true" />
          <strong>{compteDesNonCalcules(nonCalcules)}</strong>
          <span className="muted">{phraseDuProchainLot(nonCalcules, PLAFOND_DE_LA_RECEPTION)}</span>
          <button type="button" className="btn btn-outline btn-sm" disabled={occupe} onClick={() => { void calculerLesSuivants() }}>
            {BOUTON_CALCULER_LES_SUIVANTS}
          </button>
        </div>
      )}
    </Widget>
  )
}
