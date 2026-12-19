import type { ReactNode } from 'react'
import { typo } from '../../lib/typographie'
import { Link } from 'react-router-dom'
import type { DossierTab } from '../../components/DossierParcours'
import Widget from '../../components/widgets/Widget'
import {
  APERCU_EREPORTING_EXPORTE, phraseDesStatutsAnciens, phrasesDeLEreporting, prochainesPeriodes,
} from '../../lib/apercuEreporting'
import {
  ligneDEtat, phraseDeLAdresse, phraseDeLaLectureRatee, phrasesDeCeQuiManque, phrasesDeLAttente,
  phrasesDesPlateformes, type AttenteDeLEncart,
} from '../../lib/encartFactureElectronique'
import { useEtatFactureElectronique } from '../../lib/etatFactureElectroniqueLecture'
import { aujourdHuiAParis } from '../../lib/format'
import { useModulesOuverts } from '../../context/ModulesOuverts'
import { estOuvert } from '../../lib/modulesDuCabinet'
import AvisDuModuleFerme from '../../components/AvisDuModuleFerme'

// L'ENCART « FACTURE ÉLECTRONIQUE » (espace client, étape A6b2 ; conception : HISTORIQUE.md, « L'ESPACE CLIENT, LOGICIEL DE
// GESTION DU CLIENT : LE PREMIER GROUPE, LA PARITÉ, ET AU-DELÀ », §A.6). UNE carte pour les deux espaces, `espace`
// OBLIGATOIRE : à l'accueil du client « Ventes » (avec « ce qui attend », d'après les ventes que l'accueil lit une fois) et
// dans la Vue d'ensemble du cabinet (sans « ce qui attend » : l'onglet Factures le dit déjà, par ses pastilles). Ce que les
// phrases disent vit dans `lib/encartFactureElectronique.ts` (pur) ; l'état, l'adresse et ce que sa source établit sont ceux
// du module de l'état et de la fenêtre de l'adresse, jamais réécrits ici.
//
// Il LIT l'état en base (`etat_facture_electronique`) et rien d'autre : aucun appel vers une plateforme, aucune écriture.
// Rien ne se dit avant le retour de la lecture ; illisible ou refusée, la carte le dit — ni « active » ni « à compléter » —,
// et sa panne ne tait que la carte. AUCUNE fenêtre ne s'ouvre d'ici : la grille `.bento` est un conteneur, un `position:
// fixed` s'y décalerait (CLAUDE.md, « Pièges de positionnement ») ; chaque ligne MÈNE à son écran, par la navigation.
//
// Sur téléphone (la grille sous 760 px de large, requête de CONTENEUR dans `index.css`), le corps se replie : la carte est une
// TUILE, son titre et l'état en une ligne, et le lien « Mes ventes » la couvre tout entière.

type Props = { dossierId: string } & (
  | { espace: 'client'; attente: AttenteDeLEncart }
  | { espace: 'cabinet'; onNavigate: (tab: DossierTab) => void }
)

export default function EncartFactureElectronique(props: Props) {
  const { dossierId, espace } = props
  const lecture = useEtatFactureElectronique(dossierId)
  // Le jour à Paris, lu au rendu : « à venir » et « reçoit depuis » se jugent à ce jour.
  const aujourdhui = aujourdHuiAParis()
  // Au cabinet, chaque ligne mène à Justificatifs, où la plateforme et l'adresse se règlent — sous le module « Facture
  // électronique » (OPT3). Fermé, Justificatifs n'en offre rien (la relecture du cabinet neuf, 02/12/2026 : l'encart y menait
  // quand même) : l'état reste dit — l'obligation est au socle, OPT3-Q2 (A) —, les lignes ne mènent nulle part, et l'avis du
  // module dit pourquoi. En lecture des modules, rien ne mène non plus : on ne promet pas un écran avant de le savoir offert.
  const modules = useModulesOuverts()
  const reglable = espace === 'client' || estOuvert('facture_electronique', modules.ouverts)

  // Où mène une ligne : « Mes ventes » chez le client (« Tes plateformes » y est en tête, avec le bloc de l'adresse), l'onglet
  // Justificatifs au cabinet (la connexion de la plateforme et l'adresse y sont).
  const ligne = (cle: string, titre: string, contenu: ReactNode) => {
    const corps = (
      <>
        <span className="encart-fe-titre">{titre}</span>
        {contenu}
      </>
    )
    return espace === 'client'
      ? <Link key={cle} to="/mes-ventes" className="encart-fe-ligne">{corps}</Link>
      : reglable
        ? <button key={cle} type="button" className="encart-fe-ligne" onClick={() => props.onNavigate('pieces')}>{corps}</button>
        : <div key={cle} className="encart-fe-ligne">{corps}</div>
  }
  const texte = (phrases: string[]) => phrases.map((p) => <span key={p} className="encart-fe-texte">{p}</span>)

  let corps: ReactNode = null
  // Le motif d'un refus, chez le client : en infobulle de la phrase ET de la ligne d'état « Lecture impossible », que la tuile du
  // téléphone montre seule (PRAT2-Q3 (A)) — jamais dans la phrase.
  let infobulle: string | undefined
  if (lecture.etat === 'lue') {
    const { lu } = lecture
    const manque = phrasesDeCeQuiManque(lu, aujourdhui)
    corps = (
      <>
      {espace === 'cabinet' && (
        <AvisDuModuleFerme
          quoi="Relier la plateforme agréée du client et déclarer son adresse de réception" module="facture_electronique" cadre="dossier"
        />
      )}
      <div className="encart-fe-corps">
        {manque.length > 0 && ligne('manque', 'Ce qui manque', texte(manque))}
        {/* SANS ADRESSE, AUCUNE LIGNE « Adresse de réception » (démonstration rejouée, 04/12/2026) : « Ce qui manque » la nomme
            déjà, et la carte disait deux fois « Aucune adresse de réception déclarée ». La ligne mène au même écran que celle
            de ce qui manque : rien ne se perd. */}
        {lu.adresse !== null && (() => {
          const a = phraseDeLAdresse(lu.adresse, aujourdhui, espace)
          return ligne(
            'adresse', 'Adresse de réception',
            <><span className="encart-fe-texte">{typo(a.texte)}</span><span className="encart-fe-texte encart-fe-etablit">{typo(a.etablit)}</span></>,
          )
        })()}
        {ligne('plateformes', 'Plateformes', texte(phrasesDesPlateformes(lu)))}
        {/* Étape C3, derrière son drapeau : la prochaine période d'e-reporting et les statuts non relus. Drapeau baissé, ou la
            fonction d'hier (sans la clé `ereporting`), la carte est celle d'hier au caractère près. */}
        {APERCU_EREPORTING_EXPORTE && lu.ereporting !== undefined
          && ligne('ereporting', 'E-reporting', texte(phrasesDeLEreporting(prochainesPeriodes(lu.ereporting, dossierId, aujourdhui), espace)))}
        {APERCU_EREPORTING_EXPORTE && (() => {
          const statuts = phraseDesStatutsAnciens(lu, aujourdhui, espace)
          return statuts === null ? null : ligne('statuts', 'Statuts des factures', texte([statuts]))
        })()}
        {props.espace === 'client' && ligne('attente', 'Ce qui t’attend', texte(phrasesDeLAttente(props.attente, lecture)))}
      </div>
      </>
    )
  } else if (lecture.etat !== 'en_cours') {
    const ratee = phraseDeLaLectureRatee(espace, lecture)
    infobulle = ratee.technique ?? undefined
    corps = <p className="encart-fe-texte encart-fe-panne" title={infobulle}>{ratee.phrase}</p>
  }

  return (
    <Widget
      className={`span-12 encart-fe${espace === 'client' ? ' encart-fe-client' : ''}`}
      titre="Facture électronique"
      sousTitre={ligneDEtat(lecture, aujourdhui)}
      infobulleDuSousTitre={infobulle}
      action={espace === 'client'
        ? <Link to="/mes-ventes" className="btn btn-outline btn-sm encart-fe-va">Mes ventes</Link>
        : reglable ? <button type="button" className="btn btn-outline btn-sm" onClick={() => props.onNavigate('pieces')}>Régler dans Justificatifs</button> : undefined}
    >
      {corps}
    </Widget>
  )
}
