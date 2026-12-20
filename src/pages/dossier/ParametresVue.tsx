import { useEffect, useRef, useState } from 'react'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'
import { messageErreur } from '../../lib/messageErreur'
import { pourLEspace, refusDUnGesteDesVentes } from '../../lib/espaceVentes'
import { ACCES_SANS_OBJET, type AccesDuDossier } from '../../lib/auteursVentes'
import { deposerLeLogo } from '../../lib/logoDesFacturesEcriture'
import { logoDeLaVersion, type LogoPret } from '../../lib/logoDesFactures'
import { ADRESSE_DE_REPONSE_PREVUE, LIBELLE_DE_L_ADRESSE_DE_REPONSE, adresseDeLaVersion } from '../../lib/adresseDeReponse'
import {
  ADRESSE_DE_REPONSE_CONFIRMEE_PREVUE, CONFIRMATION_DE_L_ADRESSE, pastilleDeLAdresse, phraseDeLAdresseProposee, refusDeConfirmerLAdresse,
} from '../../lib/adresseDeReponseConfirmee'
import {
  confirmationDuRetraitDuLogo, messageDuLogoPose, messageDuLogoRetire, messageDuRedepot, messageFichierDeposeSansVersion,
  parametresAvecLogo, parametresSansLogo, refusDuNouveauLogo, refusDuRetraitDuLogo,
} from '../../lib/logoDesFacturesVue'
import { jourEtHeureAParis, type SaisieParametresFacturation } from '../../lib/parametresFacturation'
import { lireLesParametresFacturation, type LectureDesParametres } from '../../lib/parametresFacturationLecture'
import { confirmerAdresseDeReponse, confirmerRib, enregistrerParametresFacturation } from '../../lib/parametresFacturationEcriture'
import {
  TEXTE_ROMPUE, conditionsDeLaVersion, confirmationDuRib, etatDuRibDit, historiqueDesParametres, mentionVersionParLeClient,
  parametresEnvoyes, pastilleDuRib, phraseDEnTete, refusDeLaConfirmation, refusDeLaSaisieParametres, resumeDesParametres, ribDeLaVersion,
  ribEnVigueurDit, saisieDeLaVersion, saisieProposee, type ChampAffiche,
} from '../../lib/parametresFacturationVue'
import type { ParametresFacturation } from '../../lib/types'
import ConfirmationArticle from './ConfirmationArticle'
import LogoDesFactures from './LogoDesFactures'
import ParametresSaisieModal from './ParametresSaisieModal'
import { useDerniereLecture } from '../../lib/derniereLecture'

// « PARAMÈTRES » (espace client, étape A5b1 ; conception : HISTORIQUE.md, « L'ESPACE CLIENT, LOGICIEL DE GESTION DU CLIENT : LE
// PREMIER GROUPE, LA PARITÉ, ET AU-DELÀ », §A.5.2 et « LA FRAUDE AU FAUX RIB » ; MEG1-Q12, MEG1-Q13, A5-Q4 à A5-Q6) : les
// paramètres de facturation du dossier — le délai, le moyen proposé, l'escompte, les pénalités, des mentions, un pied de page
// et le RIB. La cinquième vue de l'onglet Factures, après « Clients » : au cabinet dans l'onglet, au client « Ventes » dans
// « Mes ventes ». Elle montre la version COURANTE et l'état de son RIB, l'historique dès deux versions, et offre « Modifier les
// paramètres » (une version NOUVELLE, tous les champs) et, au cabinet seul, « Confirmer le RIB ». L'identité légale du dossier,
// l'avis d'un changement de RIB sur les accueils et tout ce qu'une facture lira sont d'autres étapes ; le logo des factures est un
// bloc de la carte de la courante depuis l'étape A5c2a (voir plus bas).
//
// RIEN AVANT LA LECTURE, RIEN SUR UNE LECTURE PARTIELLE : « Chargement… » tant que les versions ne sont pas revenues ; lue en
// partie, refusée ou en versions qui ne font pas une chaîne, la vue le dit et n'offre AUCUN geste — une version qu'on n'aurait
// pas lue ferait dire « courante » d'une version remplacée, et « en vigueur » d'un RIB qui ne l'est plus.
//
// UN SEUL VERROU POUR TOUS LES GESTES (`gesteEnCours`, un `useRef` posé AVANT le `try`) : relâché dans le `finally`, APRÈS la
// relecture — un second clic pendant qu'elle court écrirait sur ce que la vue montrait avant —, relue aussi sur un refus, pour
// que la vue dise ce que la base a gardé (une autre saisie passée entre-temps, que le module nomme alors avant le clic).
//
// LE LOGO (étape A5c2a) : un bloc de la carte « Paramètres en cours » (`LogoDesFactures`) le montre et en juge le fichier choisi ;
// ses gestes sont d'ICI, sous ce même verrou — poser ou changer (le fichier est déposé dans le seau, PUIS une version
// nouvelle qui ne change que le logo est écrite), et retirer (une version nouvelle sans logo, après une confirmation dans la
// page). Le fichier déposé dont la version est refusée reste dans le seau : la vue le dit. Et depuis l'étape A5c2b, redéposer
// le fichier que la version courante désigne quand le seau ne le rend plus : le dépôt seul, aucune version, puis le bloc relu.
type QuiRegarde = { espace: 'cabinet'; acces: AccesDuDossier } | { espace: 'client' }

type Props = QuiRegarde & { dossierId: string }

// La lecture, gardée AVEC le dossier pour lequel elle a été faite : un autre dossier repart en chargement, et la réponse
// tardive d'un dossier quitté ne s'affiche pas.
type Lecture = { cle: string; lu: LectureDesParametres }

// Le formulaire : la version qu'il remplace, RETENUE À SON OUVERTURE (nulle pour une première), et sa saisie de départ.
type Fenetre = { remplace: ParametresFacturation | null; depart: SaisieParametresFacturation }

const CONSEQUENCE_PARTIELLE = 'Aucun geste n’est donc offert : une version qu’on n’aurait pas lue ferait dire « courante » '
  + 'd’une version remplacée, et « en vigueur » d’un RIB qui ne l’est plus.'

export default function ParametresVue(props: Props) {
  const commencerRelire = useDerniereLecture()
  const { dossierId, espace } = props
  const client = espace === 'client'
  const dire = (texte: string) => pourLEspace(espace, texte)
  const acces = props.espace === 'cabinet' ? props.acces : ACCES_SANS_OBJET
  const [lecture, setLecture] = useState<Lecture | null>(null)
  const [fenetre, setFenetre] = useState<Fenetre | null>(null)
  // La confirmation ouverte : la version telle que la vue l'a lue à l'ouverture, que la confirmation nomme.
  const [aConfirmer, setAConfirmer] = useState<ParametresFacturation | null>(null)
  // L'adresse de réponse proposée à confirmer (MAIL-REPONSE-Q2 (C), sous `ADRESSE_DE_REPONSE_CONFIRMEE_PREVUE`) : la version lue.
  const [adresseAConfirmer, setAdresseAConfirmer] = useState<ParametresFacturation | null>(null)
  // Le retrait du logo à confirmer : la version telle que la vue l'a lue à l'ouverture, que la nouvelle version remplacera.
  const [aRetirer, setARetirer] = useState<ParametresFacturation | null>(null)
  // Le dernier geste est-il un geste du logo ? Son erreur et son message se disent alors DANS le bloc du logo, sous le bouton.
  const [duLogo, setDuLogo] = useState(false)
  // Un redépôt ne change pas la version, donc pas la clé du bloc du logo : ce compteur la change, pour que le bloc reparte de
  // zéro et RELISE le fichier qu'on vient de remettre — sans quoi il dirait encore « absent ».
  const [relectureDuLogo, setRelectureDuLogo] = useState(0)
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const gesteEnCours = useRef(false)
  // Le dossier que la vue affiche, pour qu'une relecture lancée sous un dossier quitté depuis ne s'inscrive pas.
  const dossierAffiche = useRef(dossierId)

  // La première lecture, et celle d'un autre dossier : une réponse arrivée après un changement de dossier ne s'inscrit pas.
  // La lecture ne rejette jamais (son échec tombe du côté signalé).
  useEffect(() => {
    let annule = false
    dossierAffiche.current = dossierId
    lireLesParametresFacturation(dossierId).then((lu) => { if (!annule) setLecture({ cle: dossierId, lu }) })
    return () => { annule = true }
  }, [dossierId])

  // La relecture d'après une écriture : les gestes sont sous verrou, deux relectures ne se croisent donc pas.
  async function relire() {
    const courante = commencerRelire()
    const lu = await lireLesParametresFacturation(dossierId)
    if (!courante()) return
    if (dossierAffiche.current === dossierId) setLecture({ cle: dossierId, lu })
  }

  // Le verrou des deux gestes. Posé avant le `try` : dans le `try`, le `return` du deuxième clic sortirait par le `finally` et
  // relâcherait le verrou du PREMIER, encore en cours.
  async function sousVerrou(repli: string, ecrire: () => Promise<string>, geste: 'logo' | 'autre' = 'autre'): Promise<boolean> {
    if (gesteEnCours.current) return false
    gesteEnCours.current = true
    setDuLogo(geste === 'logo')
    setOccupe(true)
    setErreur(null)
    setMessage(null)
    let reussi = false
    try {
      setMessage(await ecrire())
      reussi = true
    } catch (e) {
      // Une connexion coupée se dit telle, le geste peut-être fait (`refusDUnGesteDesVentes`), tutoyée au client.
      setErreur(dire(refusDUnGesteDesVentes(e, repli)))
    } finally {
      await relire()
      gesteEnCours.current = false
      setOccupe(false)
    }
    return reussi
  }

  const courante = lecture?.cle === dossierId ? lecture.lu : null
  if (courante == null) return <p className="muted">Chargement…</p>

  const versions = courante.lignes
  const resume = resumeDesParametres(courante, dossierId)
  // Aucun geste ne part d'une lecture partielle ni d'une chaîne rompue.
  const peutEcrire = resume.etat === 'aucune' || resume.etat === 'courante'

  async function enregistrer(saisie: SaisieParametresFacturation, remplace: ParametresFacturation | null) {
    // Seconde ceinture : le bouton est déjà grisé sous ce refus.
    const refus = refusDeLaSaisieParametres(dossierId, remplace?.id ?? null, saisie, versions)
    if (refus) {
      setErreur(refus === 'rompue' ? TEXTE_ROMPUE : dire(refus.message))
      return
    }
    const fait = await sousVerrou('Les paramètres de facturation n’ont pas pu être enregistrés.', async () => {
      // La saisie et le logo de la version remplacée, repris (étape A5c1) : ce formulaire ne l'offre pas, il ne le retire pas.
      const ecrite = await enregistrerParametresFacturation(dossierId, remplace?.id ?? null, parametresEnvoyes(remplace, saisie))
      return `Paramètres enregistrés le ${jourEtHeureAParis(ecrite.cree_le)}.`
    })
    if (fait) setFenetre(null)
  }

  async function confirmer(version: ParametresFacturation) {
    const refus = refusDeLaConfirmation(dossierId, version.id, versions)
    if (refus) {
      setErreur(refus === 'rompue' ? TEXTE_ROMPUE : refus.message)
      return
    }
    const fait = await sousVerrou('Le RIB n’a pas pu être confirmé.', async () => {
      await confirmerRib(dossierId, version.id)
      return 'RIB confirmé.'
    })
    if (fait) setAConfirmer(null)
  }

  async function confirmerLAdresse(version: ParametresFacturation) {
    const refus = refusDeConfirmerLAdresse(dossierId, version.id, versions)
    if (refus) {
      setErreur(refus === 'rompue' ? TEXTE_ROMPUE : refus.message)
      return
    }
    const fait = await sousVerrou('L’adresse de réponse n’a pas pu être confirmée.', async () => {
      await confirmerAdresseDeReponse(dossierId, version.id)
      return 'Adresse de réponse confirmée.'
    })
    if (fait) setAdresseAConfirmer(null)
  }

  // Poser ou changer le logo : le fichier d'abord (`deposerLeLogo`, qui le rejuge et reconnaît un fichier déjà là), puis UNE
  // version nouvelle qui ne change que le logo — tous les autres champs de la courante, tels qu'elle les porte. Un dépôt
  // réussi dont la version est refusée laisse le fichier dans le seau (A5C-Q3) : la vue le dit.
  async function poserLeLogo(version: ParametresFacturation, fichier: File, pret: LogoPret) {
    // Seconde ceinture : le bouton est déjà grisé sous ce refus.
    const refus = refusDuNouveauLogo(dossierId, version, versions, pret)
    if (refus) {
      setDuLogo(true)
      setErreur(refus === 'rompue' ? TEXTE_ROMPUE : dire(refus.message))
      return
    }
    const avait = logoDeLaVersion(version) !== null
    await sousVerrou('Le logo n’a pas pu être posé.', async () => {
      const depot = await deposerLeLogo(dossierId, fichier, pret.empreinte)
      let ecrite
      try {
        ecrite = await enregistrerParametresFacturation(
          dossierId, version.id, parametresAvecLogo(version, { logo_chemin: depot.pret.chemin, logo_sha256: depot.pret.empreinte }),
        )
      } catch (e) {
        throw new Error(messageFichierDeposeSansVersion(espace, messageErreur(e, 'Les paramètres de facturation n’ont pas pu être enregistrés.')))
      }
      return messageDuLogoPose(avait ? 'change' : 'pose', ecrite.cree_le, depot.dejaLa)
    }, 'logo')
  }

  // Redéposer le fichier que la version désigne, absent du seau (étape A5c2b) : `deposerLeLogo` le rejuge, exige l'empreinte
  // que le bloc a vue — celle de la version, le bouton n'existant que pour elle —, ne l'écrase jamais (`upsert: false`) et
  // relit un nom déjà pris. Le chemin est donc celui que la version désigne : le même dossier, le même nom d'empreinte, le
  // même type. Aucune version n'est écrite ; le bloc repart et relit le fichier.
  async function redeposerLeLogo(fichier: File, pret: LogoPret) {
    await sousVerrou('Le fichier du logo n’a pas pu être redéposé.', async () => {
      const depot = await deposerLeLogo(dossierId, fichier, pret.empreinte)
      setRelectureDuLogo((n) => n + 1)
      return messageDuRedepot(depot.dejaLa)
    }, 'logo')
  }

  async function retirerLeLogo(version: ParametresFacturation) {
    const refus = refusDuRetraitDuLogo(dossierId, version, versions)
    if (refus) {
      setDuLogo(true)
      setErreur(refus === 'rompue' ? TEXTE_ROMPUE : dire(refus.message))
      return
    }
    const fait = await sousVerrou('Le logo n’a pas pu être retiré.', async () => {
      const ecrite = await enregistrerParametresFacturation(dossierId, version.id, parametresSansLogo(version))
      return messageDuLogoRetire(ecrite.cree_le)
    }, 'logo')
    if (fait) setARetirer(null)
  }

  function proposerLeRetrait(version: ParametresFacturation) {
    setDuLogo(true)
    setErreur(null)
    setMessage(null)
    setARetirer(version)
  }

  function ouvrir(remplace: ParametresFacturation | null) {
    setDuLogo(false)
    setErreur(null)
    setMessage(null)
    setFenetre({ remplace, depart: remplace ? saisieDeLaVersion(remplace) : saisieProposee() })
  }

  function proposerLaConfirmation(version: ParametresFacturation) {
    setDuLogo(false)
    setErreur(null)
    setMessage(null)
    setAConfirmer(version)
  }

  function proposerLaConfirmationDeLAdresse(version: ParametresFacturation) {
    setDuLogo(false)
    setErreur(null)
    setMessage(null)
    setAdresseAConfirmer(version)
  }

  const historique = historiqueDesParametres(versions, dossierId, espace, acces)
  const confirmation = aConfirmer ? confirmationDuRib(versions, dossierId, aConfirmer, acces) : null
  const refusConfirmation = aConfirmer ? refusDeLaConfirmation(dossierId, aConfirmer.id, versions) : null
  const refusDeLAdresse = adresseAConfirmer ? refusDeConfirmerLAdresse(dossierId, adresseAConfirmer.id, versions) : null
  const retrait = aRetirer ? confirmationDuRetraitDuLogo() : null
  const refusRetrait = aRetirer ? refusDuRetraitDuLogo(dossierId, aRetirer, versions) : null
  // Le bloc du logo dit l'erreur et le message d'un geste du logo, sauf quand la confirmation du retrait, ouverte, les dit.
  const blocDuLogo = <LogoDesFactures
    key={resume.etat === 'courante' ? `${dossierId}:${resume.version.id}:${relectureDuLogo}` : `${dossierId}:aucune`}
    dossierId={dossierId} espace={espace} courante={resume.etat === 'courante' ? resume.version : null} versions={versions}
    occupe={occupe} erreur={duLogo && !aRetirer ? erreur : null} message={duLogo ? message : null}
    onPoser={(version, fichier, pret) => { void poserLeLogo(version, fichier, pret) }}
    onRedeposer={(_version, fichier, pret) => { void redeposerLeLogo(fichier, pret) }}
    onProposerLeRetrait={proposerLeRetrait}
  />

  return (
    <>
      <p className="muted" style={{ marginTop: 0 }}>{phraseDEnTete(espace)}</p>

      <BandeauLecturePartielle
        quoi={client ? 'Tes paramètres de facturation' : 'Les paramètres de facturation du dossier'} accord="lus"
        motif={resume.etat === 'incomplete' ? resume.motif : null} consequence={CONSEQUENCE_PARTIELLE} technique={!client}
      />
      {resume.etat === 'rompue' && <p className="error-text">{TEXTE_ROMPUE}</p>}

      {/* L'erreur et le message d'un geste se disent là où ils sont posés : dans la fenêtre, la confirmation ou le bloc du logo
          (qui ne se montrent que sur une lecture entière, `peutEcrire`). Relue en partie après le geste, aucune ne se montre plus : ils
          se disent alors ici, sinon un « peut-être enregistré » ou un « logo posé » disparaîtrait avec elles (13/12/2026). */}
      {(!peutEcrire || (!fenetre && !aConfirmer && !adresseAConfirmer && !aRetirer && !duLogo)) && erreur && <p className="error-text" role="alert">{erreur}</p>}
      {(!peutEcrire || !duLogo) && message && <p role="status">{message}</p>}

      {resume.etat === 'aucune' && (
        <div className="card">
          <p style={{ marginTop: 0 }}>
            {client ? 'Tu n’as encore enregistré aucun paramètre de facturation.' : 'Aucun paramètre de facturation n’est enregistré pour ce dossier.'}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button type="button" className="btn btn-primary btn-sm" disabled={occupe} onClick={() => ouvrir(null)}>
              Renseigner les paramètres
            </button>
          </div>
          {blocDuLogo}
        </div>
      )}

      {resume.etat === 'courante' && (() => {
        const v = resume.version
        const auteur = mentionVersionParLeClient(acces, v)
        const rib = ribDeLaVersion(v)
        const pastille = pastilleDuRib(v)
        const etatRib = etatDuRibDit(versions, dossierId, v.id, espace, acces)
        const enVigueur = ribEnVigueurDit(versions, dossierId, espace)
        return (
          <div className="card">
            <h3 style={{ margin: '0 0 4px', fontSize: '1rem' }}>Paramètres en cours</h3>
            <p className="muted" style={{ margin: '0 0 10px', fontSize: '0.84rem' }}>
              Enregistrés le {jourEtHeureAParis(v.cree_le)}
              {auteur && <> <span className="badge badge-neutral badge-une-ligne" title={auteur.titre}>{auteur.libelle}</span></>}
            </p>
            <Champs champs={conditionsDeLaVersion(v)} nom="Conditions" />
            {/* L'adresse de réponse des e-mails (MAIL-REPONSE-Q1 (A)) : le drapeau levé et sa colonne lue seulement. */}
            {ADRESSE_DE_REPONSE_PREVUE && adresseDeLaVersion(v) !== 'non lue' && (
              <dl className="plateforme-resume" aria-label={LIBELLE_DE_L_ADRESSE_DE_REPONSE}>
                <dt>{LIBELLE_DE_L_ADRESSE_DE_REPONSE}</dt>
                {v.adresse_de_reponse
                  ? <dd className="courriel">
                      {v.adresse_de_reponse}
                      {/* MAIL-REPONSE-Q2 (C) : la préparée 66 en base, une adresse posée par un client n'est que proposée. */}
                      {ADRESSE_DE_REPONSE_CONFIRMEE_PREVUE && pastilleDeLAdresse(v) && (
                        <> <span className="badge badge-warning badge-une-ligne">{pastilleDeLAdresse(v)}</span></>
                      )}
                    </dd>
                  : <dd className="muted">Aucune</dd>}
              </dl>
            )}
            {ADRESSE_DE_REPONSE_PREVUE && ADRESSE_DE_REPONSE_CONFIRMEE_PREVUE && phraseDeLAdresseProposee(versions, dossierId, v) && (
              <p style={{ margin: '0 0 8px' }}>{phraseDeLAdresseProposee(versions, dossierId, v)}</p>
            )}

            <h3 style={{ margin: '14px 0 6px', fontSize: '1rem' }}>
              RIB{' '}
              {pastille && <span className={`badge ${pastille === 'Proposé' ? 'badge-warning' : 'badge-neutral'} badge-une-ligne`}>{pastille}</span>}
            </h3>
            {rib ? <Champs champs={rib} nom="RIB" /> : null}
            {typeof etatRib === 'string' && <p style={{ margin: '0 0 8px' }}>{etatRib}</p>}
            {enVigueur && (
              <div className="note-info" style={{ marginBottom: 8 }}>
                <p style={{ margin: 0 }}>{enVigueur.phrase}</p>
                {enVigueur.rib && <Champs champs={enVigueur.rib} nom="RIB en vigueur" />}
              </div>
            )}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
              <button type="button" className="btn btn-primary btn-sm" disabled={occupe} onClick={() => ouvrir(v)}>
                Modifier les paramètres
              </button>
              {/* Le cabinet seul confirme ; la vue du client n'a pas ce geste (la base le lui refuserait). */}
              {!client && v.iban !== null && v.rib_etat === 'propose' && (
                <button type="button" className="btn btn-outline btn-sm" disabled={occupe} onClick={() => proposerLaConfirmation(v)}>
                  Confirmer le RIB
                </button>
              )}
              {!client && ADRESSE_DE_REPONSE_PREVUE && ADRESSE_DE_REPONSE_CONFIRMEE_PREVUE && pastilleDeLAdresse(v) && (
                <button type="button" className="btn btn-outline btn-sm" disabled={occupe} onClick={() => proposerLaConfirmationDeLAdresse(v)}>
                  {CONFIRMATION_DE_L_ADRESSE.bouton}
                </button>
              )}
            </div>

            {blocDuLogo}
          </div>
        )
      })()}

      {peutEcrire && Array.isArray(historique) && historique.length > 1 && (
        <>
          <h3 style={{ margin: '16px 0 8px', fontSize: '1rem' }}>Historique</h3>
          <div className="card table-scroll" style={{ padding: 0 }}>
            <div className="tableau-adaptable">
              <table className="table-empilable table-empilable-en-carte" aria-label="Historique des paramètres">
                <thead>
                  <tr><th>Version</th><th>Enregistrée</th><th>Changements</th><th>RIB</th></tr>
                </thead>
                <tbody>
                  {historique.map((h) => (
                    <tr key={h.version.id}>
                      <td data-libelle="Version">{h.courante ? 'Courante' : 'Remplacée'}</td>
                      <td data-libelle="Enregistrée">
                        <div className="pastilles-empilees">
                          <span>{h.quand}</span>
                          {h.parLeClient && <span className="badge badge-neutral badge-une-ligne" title={h.parLeClient.titre}>{h.parLeClient.libelle}</span>}
                        </div>
                      </td>
                      <td data-libelle="Changements">
                        {h.changes === null ? 'Première version' : h.changes.length === 0 ? 'Aucun champ changé' : h.changes.join(' ; ')}
                      </td>
                      <td data-libelle="RIB">{h.rib}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {fenetre && peutEcrire && (
        <ParametresSaisieModal
          dossierId={dossierId}
          espace={espace}
          remplace={fenetre.remplace}
          depart={fenetre.depart}
          versions={versions}
          occupe={occupe}
          erreur={erreur}
          onEnregistrer={(saisie) => enregistrer(saisie, fenetre.remplace)}
          onClose={() => setFenetre(null)}
        />
      )}

      {aRetirer && retrait && peutEcrire && (
        <ConfirmationArticle
          titre={retrait.titre}
          boutonLabel="Retirer le logo"
          occupe={occupe}
          refus={refusRetrait === 'rompue' ? TEXTE_ROMPUE : refusRetrait ? dire(refusRetrait.message) : null}
          erreur={erreur}
          onConfirmer={() => { void retirerLeLogo(aRetirer) }}
          onAnnuler={() => setARetirer(null)}
        >
          {retrait.paragraphes.map((p) => <p key={p}>{p}</p>)}
        </ConfirmationArticle>
      )}

      {aConfirmer && !client && peutEcrire && (
        <ConfirmationArticle
          titre="Confirmer le RIB"
          boutonLabel="Confirmer le RIB"
          occupe={occupe}
          refus={refusConfirmation === 'rompue' ? TEXTE_ROMPUE : refusConfirmation?.message ?? (confirmation ? null : 'Cette version n’a pas de RIB proposé à confirmer.')}
          erreur={erreur}
          onConfirmer={() => confirmer(aConfirmer)}
          onAnnuler={() => setAConfirmer(null)}
        >
          {confirmation && (
            <>
              <Champs champs={confirmation.rib} nom="RIB à confirmer" />
              <p>{confirmation.propose}</p>
              <p>{confirmation.fait}</p>
              <p className="note-info">{confirmation.conseil}</p>
            </>
          )}
        </ConfirmationArticle>
      )}

      {adresseAConfirmer && !client && peutEcrire && ADRESSE_DE_REPONSE_CONFIRMEE_PREVUE && (
        <ConfirmationArticle
          titre={CONFIRMATION_DE_L_ADRESSE.titre}
          boutonLabel={CONFIRMATION_DE_L_ADRESSE.bouton}
          occupe={occupe}
          refus={refusDeLAdresse === 'rompue' ? TEXTE_ROMPUE : refusDeLAdresse?.message ?? null}
          erreur={erreur}
          onConfirmer={() => confirmerLAdresse(adresseAConfirmer)}
          onAnnuler={() => setAdresseAConfirmer(null)}
        >
          <p className="courriel">{adresseAConfirmer.adresse_de_reponse}</p>
          <p>{CONFIRMATION_DE_L_ADRESSE.fait}</p>
          <p className="note-info">{CONFIRMATION_DE_L_ADRESSE.conseil}</p>
        </ConfirmationArticle>
      )}
    </>
  )
}

// Une liste de champs, chacun sous son libellé ; un champ vide dit tel, en discret.
function Champs({ champs, nom }: { champs: readonly ChampAffiche[]; nom: string }) {
  return (
    <dl className="plateforme-resume" aria-label={nom}>
      {champs.map((c) => (
        <div key={c.champ} style={{ display: 'contents' }}>
          <dt>{c.libelle}</dt>
          <dd className={c.vide ? 'muted' : undefined} style={{ whiteSpace: 'pre-line' }}>{c.valeur}</dd>
        </div>
      ))}
    </dl>
  )
}
