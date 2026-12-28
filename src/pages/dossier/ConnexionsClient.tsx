import { useEffect, useRef, useState } from 'react'
import { useDerniereLecture } from '../../lib/derniereLecture'
import { useFocusRenduALaFermeture } from '../../lib/focusApresGeste'
import { lireSynchronisationSuperPdp, type ConnexionPlateformeVue } from '../../lib/receptionPlateforme'
import { pourLEspace } from '../../lib/espaceVentes'
import { aujourdHuiAParis } from '../../lib/format'
import { useAdressesReception } from '../../lib/useAdressesReception'
import { direLaPriseEffet, direLaVerification, libelleMaille, resumeDesAdresses } from '../../lib/adressesReceptionVue'
import AdresseReceptionModal from './AdresseReceptionModal'
import PlateformeClientModal from './PlateformeClientModal'
import SuperPdpModal from './SuperPdpModal'

// LES CONNEXIONS DU CLIENT, DANS « MES VENTES » (espace client, étape P4b ; conception : HISTORIQUE.md, « L'ESPACE CLIENT
// DEVIENT LE LOGICIEL DE GESTION DU CLIENT : LA CONCEPTION », §5.1). Sous l'hypothèse EC-Q4 — « le client relie aussi sa
// plateforme », pas encore tranchée par le cabinet —, que les fonctions de la vente honorent depuis P3 (`src/test/quiPeutQuoi.ts`) :
// l'état de sa plateforme agréée et de Super PDP, et les deux fenêtres du cabinet en mode client, où seuls les gestes de la
// vente existent. Le jour où le cabinet répondrait « le cabinet seul », cette section se retire avec la ligne de la table.
//
// RIEN NE PART CHEZ UNE PLATEFORME À L'OUVERTURE : la connexion est celle que l'onglet a lue (action « statut » de
// `plateforme-agreee`, qui ne lit que la base), Super PDP se lit de même (`superpdp-credentials`, action « status »). Rien ne
// se dit avant la réponse — « aucune n'est reliée » d'une connexion qu'on n'a pas lue serait faux —, et une lecture ratée
// se dit avec son motif, sans geste qui la remplacerait. À la fermeture d'une fenêtre, les deux se relisent : elle a pu
// relier, modifier ou retirer.
//
// UN TROISIÈME BLOC, « Ton adresse de réception » (étape A6b1, MEG1-Q16) : l'adresse sous laquelle ton activité reçoit ses
// factures électroniques, DÉCLARÉE par le client « Ventes » ou son cabinet. Même règle : rien ne se dit avant la lecture ;
// « aucune adresse » seulement d'une liste lue en entier ; lue en partie ou en lignes qui ne font pas une chaîne, le bloc le
// dit et n'offre que « Réessayer ». Il ne lit que la base (rien n'est envoyé à l'annuaire) ; sa fenêtre est la même que celle
// du cabinet (`AdresseReceptionModal`, `espace="client"`), et à sa fermeture le bloc se relit.

interface Props {
  dossierId: string
  /** La connexion lue par l'onglet : `undefined` tant qu'elle n'est pas lue, ou quand sa lecture a échoué. */
  connexion: ConnexionPlateformeVue | null | undefined
  connexionErreur: string | null
  /** Relit la connexion de l'onglet (après une fenêtre, ou sur « Réessayer »). */
  relireConnexion: () => Promise<void>
}

type EtatSuperPdp = { configuree: boolean; erreur: null } | { configuree: null; erreur: string }

export default function ConnexionsClient({ dossierId, connexion, connexionErreur, relireConnexion }: Props) {
  const dire = (texte: string) => pourLEspace('client', texte)
  // `null` tant que la base n'a pas répondu.
  const [superPdp, setSuperPdp] = useState<EtatSuperPdp | null>(null)
  const [ouverte, setOuverte] = useState<'plateforme' | 'superpdp' | 'adresse' | null>(null)
  const { lu: adresses, relire: relireAdresses } = useAdressesReception(dossierId)
  // FEN2-Q2 (A) : à la fermeture d'une fenêtre, l'encart se relit et son bouton (l'ouvreur) quitte la page le temps de la
  // lecture ; le focus revient alors au titre de l'encart, jamais au document.
  const titre = useRef<HTMLHeadingElement | null>(null)
  useFocusRenduALaFermeture(ouverte, () => titre.current)

  // La lecture de l'ouverture et chaque relecture prennent leur numéro (COURSES-SETAWAIT-Q1 (A), lib/derniereLecture.ts) : une
  // lecture plus lente, partie avant, n'écrit plus par-dessus la plus récente.
  const commencerLaLecture = useDerniereLecture()
  useEffect(() => {
    let annule = false
    const courante = commencerLaLecture()
    lireSynchronisationSuperPdp(dossierId).then((r) => { if (!annule && courante()) setSuperPdp(r) })
    return () => { annule = true }
  }, [dossierId, commencerLaLecture])

  async function relireSuperPdp() {
    const courante = commencerLaLecture()
    setSuperPdp(null)
    const r = await lireSynchronisationSuperPdp(dossierId)
    if (!courante()) return
    setSuperPdp(r)
  }

  const aujourdhui = aujourdHuiAParis()
  const resumeAdresse = adresses === null ? null : resumeDesAdresses(adresses.adresses, dossierId, aujourdhui)

  function fermer() {
    setOuverte(null)
    void relireConnexion()
    void relireSuperPdp()
    void relireAdresses(true)
  }

  return (
    <section className="connexions-client" aria-labelledby="connexions-client-titre">
      <h3 id="connexions-client-titre" ref={titre}>Tes plateformes</h3>
      <div className="plateforme-statuts">
        {connexionErreur ? (
          <p>
            Ta plateforme agréée : {dire(connexionErreur)} Elle ne se relie ni ne se relève d’ici tant qu’elle n’est pas lue.
          </p>
        ) : connexion === undefined ? (
          <p className="muted">Ta plateforme agréée : chargement…</p>
        ) : connexion === null ? (
          <p>
            Ta plateforme agréée : aucune n’est reliée à ton activité. Relie celle par laquelle ton activité émet ses factures
            pour les y transmettre d’ici et en relever les statuts.
          </p>
        ) : (
          <p>Ta plateforme agréée : {connexion.nom} <span className="muted">({connexion.hote})</span>, reliée à ton activité.</p>
        )}
        {connexionErreur ? (
          <button type="button" className="btn btn-outline btn-sm" onClick={() => void relireConnexion()} aria-label="Réessayer la lecture de ta plateforme">Réessayer</button>
        ) : connexion !== undefined && (
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setOuverte('plateforme')}>
            {connexion ? 'Gérer ta plateforme' : 'Relier ta plateforme'}
          </button>
        )}
      </div>
      {/* « Super PDP » seul ne dit rien au client (relecture à 390 px, 04/12/2026) : la plateforme partenaire, nommée. */}
      <div className="plateforme-statuts">
        {superPdp === null ? (
          <p className="muted">Ta plateforme partenaire (Super PDP) : chargement…</p>
        ) : superPdp.erreur !== null ? (
          <p>Ta plateforme partenaire (Super PDP) : {dire(superPdp.erreur)}</p>
        ) : superPdp.configuree ? (
          <p>Ta plateforme partenaire (Super PDP) : reliée à ton activité.</p>
        ) : (
          <p>Ta plateforme partenaire (Super PDP) : pas reliée à ton activité. Relie-la si ton activité y émet ses factures.</p>
        )}
        {superPdp?.erreur != null ? (
          <button type="button" className="btn btn-outline btn-sm" onClick={() => void relireSuperPdp()} aria-label="Réessayer la lecture de Super PDP">Réessayer</button>
        ) : superPdp !== null && (
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setOuverte('superpdp')}>
            {superPdp.configuree ? 'Gérer Super PDP' : 'Relier Super PDP'}
          </button>
        )}
      </div>

      <div className="plateforme-statuts">
        {resumeAdresse === null ? (
          <p className="muted">Ton adresse de réception : chargement…</p>
        ) : resumeAdresse.etat === 'incomplete' ? (
          <p>
            Ton adresse de réception : elle n’a pas pu être lue en entier ({resumeAdresse.motif}). Elle ne se déclare pas d’ici
            tant qu’elle n’est pas lue.
          </p>
        ) : resumeAdresse.etat === 'rompue' ? (
          <p>
            Ton adresse de réception : ses versions lues ne forment pas une suite, aucune n’est donc dite courante. Elle ne se
            déclare pas d’ici tant qu’elle n’est pas lue correctement.
          </p>
        ) : resumeAdresse.etat === 'aucune' ? (
          <p>
            Ton adresse de réception : tu n’en as pas encore déclaré. Déclare celle sous laquelle ton activité reçoit ses factures
            électroniques, vérifiée sur le portail de l’annuaire ou sur ta plateforme.
          </p>
        ) : (
          <p>
            Ton adresse de réception : {resumeAdresse.adresse.identifiant} ({libelleMaille(resumeAdresse.adresse.forme, 'client')}), chez{' '}
            {resumeAdresse.adresse.plateforme}. {direLaPriseEffet(resumeAdresse.adresse.prise_effet, aujourdhui)}.{' '}
            {direLaVerification(resumeAdresse.adresse)}.
          </p>
        )}
        {resumeAdresse?.etat === 'incomplete' || resumeAdresse?.etat === 'rompue' ? (
          <button type="button" className="btn btn-outline btn-sm" onClick={() => void relireAdresses(true)} aria-label="Réessayer la lecture de ton adresse de réception">Réessayer</button>
        ) : resumeAdresse !== null && (
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setOuverte('adresse')}>
            {resumeAdresse.etat === 'courante' ? 'Gérer ton adresse' : 'Déclarer ton adresse'}
          </button>
        )}
      </div>

      {ouverte === 'plateforme' && <PlateformeClientModal espace="client" dossierId={dossierId} onClose={fermer} />}
      {ouverte === 'superpdp' && <SuperPdpModal espace="client" dossierId={dossierId} onClose={fermer} />}
      {ouverte === 'adresse' && <AdresseReceptionModal espace="client" dossierId={dossierId} onClose={fermer} />}
    </section>
  )
}
