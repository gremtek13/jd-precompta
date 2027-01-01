import CarteDeFenetre from '../../components/CarteDeFenetre'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import BarreRecherche from '../../components/BarreRecherche'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'
import { correspondALaRecherche } from '../../lib/recherche'
import { aujourdHuiAParis, formatDate } from '../../lib/format'
import { telechargerTexte } from '../../lib/fec'
import { motifDeLaLecture, motifSelonLEspace } from '../../lib/motifAuClient'
import { pourLEspace, refusDUnGesteDesVentes } from '../../lib/espaceVentes'
import { ACCES_SANS_OBJET, type AccesDuDossier } from '../../lib/auteursVentes'
import { nomDansUnRefus } from '../../lib/articles'
import { saisieQuiPart, type ContactEnvoye, type SaisieContact } from '../../lib/contacts'
import { IMPORT_CONTACTS_EXPORTE, refusImportContacts } from '../../lib/contactsImport'
import { CODES_DES_CLIENTS_PREVUS, LIBELLE_DU_CODE_CLIENT, phraseDuCodeClient } from '../../lib/codesDesClients'
import {
  ficheDuContactCsv, messageDeLExportDeLaFiche, nomFichierDeLaFiche, phraseDeLExportDeLaFiche,
} from '../../lib/contactsExport'
import { lireLesContacts, type LectureDesContacts } from '../../lib/contactsLecture'
import {
  delierFicheLiee, effacerContact, enregistrerContact, enregistrerFicheLiee, importerContacts, reprendreContact, retirerContact,
} from '../../lib/contactsEcriture'
import {
  libelleTypeContact, champsDeRechercheContact, confirmationDeLEffacement, contactsAffichables, contactsAffiches, delaiAffiche,
  gestesDuContact, identifiantAffiche, infoDesSoins, mentionContactParLeClient, refusDeLaSaisieContact, saisieInitialeContact,
  signalementDesSoins,
} from '../../lib/contactsVue'
import type { ArticleExoneration, Contact } from '../../lib/types'
import { DEVIS_CITENT_UN_CONTACT } from '../../lib/devis'
import { contactsSansActivite, phraseDuContactSansActivite } from '../../lib/contactsInactifs'
import { lireLesActivitesDesContacts, type LectureDesActivites } from '../../lib/contactsInactifsLecture'
import ContactSaisieModal from './ContactSaisieModal'
import ContactsImportModal from './ContactsImportModal'
import FichesLieesSection from './FichesLieesSection'
import { FICHES_LIEES_PREVUES, contactNomme, type ContactNomme, type FicheLiee } from '../../lib/fichesLiees'
import { useDerniereLecture } from '../../lib/derniereLecture'
import { estUneCoupureDuReseau } from '../../lib/coupureDuReseau'
import { issueDUneCreationCoupee, phraseDeLaCreationCoupee } from '../../lib/creationCoupee'
import { VERSION_LUE_DES_FICHES_PREVUE, avecLaVersionLue, estLaFicheChangee, phraseDeLaFicheRelue, phraseDeLaFicheRelueApresUneCoupure } from '../../lib/versionLueDesFiches'

// « CLIENTS » (espace client, étape A4b1 ; conception : HISTORIQUE.md, « L'ESPACE CLIENT, LOGICIEL DE GESTION DU CLIENT : LE
// PREMIER GROUPE, LA PARITÉ, ET AU-DELÀ », §A.4) : le fichier des clients du client — la liste et ses gestes (nouveau client,
// modifier, retirer, reprendre, effacer). La vue « Clients » de l'onglet Factures, à côté de « Factures », « Règlements » et
// « Articles » : au cabinet dans l'onglet, au client « Ventes » dans « Mes ventes ». Le choix d'un client dans le formulaire d'une
// facture (étape A4b2) et les clients sans activité depuis trois ans ne sont pas d'ici ; l'import d'un fichier (étape A4b3b,
// `ContactsImportModal`) s'ouvre d'ici, sous le même verrou que les quatre gestes ; « Exporter la fiche » (étape A4b3c) télécharge
// la fiche d'une ligne DÉJÀ LUE — rien ne s'écrit, aucun verrou —, grisé pendant une écriture comme les autres gestes de la ligne.
//
// QUI ÉCRIT : le cabinet ET le client « Ventes », par les mêmes fonctions de la base (MEG1-Q1) ; ce que chacune refuserait est
// dit avant le clic par le module `lib/contacts.ts`, et la base juge encore — son refus se dit sous ses mots. Le client répond
// des données de ses clients, le cabinet agit pour lui (MEG1-Q11) : un contact s'EFFACE, après une confirmation qui nomme ce
// qui part.
//
// RIEN AVANT LA LECTURE, RIEN SUR UNE LECTURE PARTIELLE : « Chargement… » tant que les contacts ne sont pas revenus ; un vide ne
// se dit que d'une liste lue en entier ; lue en partie, la liste porte son bandeau et AUCUN geste (l'unicité d'un SIRET ne se
// juge pas sur des contacts qu'on n'a pas lus). Un contact effacé est LU et ne se MONTRE jamais.
//
// UN SEUL VERROU POUR LES QUATRE GESTES ET L'IMPORT (`gesteEnCours`, un `useRef` posé AVANT le `try`) : relâché dans le `finally`, APRÈS la
// relecture de la liste — un second clic pendant qu'elle court écrirait sur ce que la liste montrait avant —, relue aussi sur
// un refus, pour que la liste dise ce que la base a gardé.
type QuiRegarde = { espace: 'cabinet'; acces: AccesDuDossier } | { espace: 'client' }

type Props = QuiRegarde & {
  dossierId: string
  // L'article d'exonération du dossier, que la règle des soins lit (MEG1-Q10, A4-Q1) : celui que l'onglet reçoit déjà.
  articleExoneration: ArticleExoneration | null
}

// La lecture, gardée AVEC le dossier pour lequel elle a été faite : un autre dossier repart en chargement, et la réponse
// tardive d'un dossier quitté ne s'affiche pas.
// L'échec garde l'erreur elle-même : sa phrase dépend de l'espace, son message de la base n'est dit qu'au cabinet (PRAT4-Q1).
type Lecture = { cle: string; lu: LectureDesContacts } | { cle: string; echec: unknown }
type LectureActivites = { cle: string; lu: LectureDesActivites } | { cle: string; echec: unknown }

// La liste des clients sans activité depuis trois ans ne se dit que de lectures ENTIÈRES (les clients, leurs factures et leurs
// devis) : une facture ou un devis qu'on n'a pas lu rendrait « sans activité » un client qui en a.
const CONSEQUENCE_ACTIVITES_PARTIELLE = 'La liste des clients sans activité depuis trois ans ne se dit donc pas, et aucun geste '
  + 'n’y est offert.'

const CONSEQUENCE_PARTIELLE = 'Aucun geste n’est donc offert : une liste tronquée dirait « libre » un SIRET déjà pris, '
  + 'et « aucun client » d’un fichier qui en a.'

export default function ContactsVue(props: Props) {
  const commencerRelire = useDerniereLecture()
  const { dossierId, articleExoneration, espace } = props
  const dire = (texte: string) => pourLEspace(espace, texte)
  // La lecture ratée des factures et des devis : la phrase, puis le message de la base au cabinet seul (PRAT4-Q1).
  const activitesNonLues = (erreur: unknown) => motifSelonLEspace(espace, motifDeLaLecture(
    espace === 'client' ? 'Tes factures et tes devis n’ont pas pu être lus' : 'Les factures et les devis n’ont pas pu être lus', erreur,
  ))
  const acces = props.espace === 'cabinet' ? props.acces : ACCES_SANS_OBJET
  const [lecture, setLecture] = useState<Lecture | null>(null)
  const [recherche, setRecherche] = useState('')
  const [avecLesRetires, setAvecLesRetires] = useState(false)
  // La saisie ouverte : un contact neuf (`contact` nul) ou celui qu'on modifie, tel que la liste l'a lu.
  const [fenetre, setFenetre] = useState<{ contact: ContactNomme | null } | null>(null)
  // L'effacement proposé : le contact tel que la liste l'a lu, que la confirmation nomme.
  const [aEffacer, setAEffacer] = useState<ContactNomme | null>(null)
  // La fenêtre « Importer des clients » est ouverte.
  const [importOuvert, setImportOuvert] = useState(false)
  // Une fenêtre des fiches reliées (LM3) est ouverte : l'erreur s'y dit, pas ici.
  const [ficheOuverte, setFicheOuverte] = useState(false)
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const gesteEnCours = useRef(false)
  // Les factures et les devis qui citent un contact (sous `DEVIS_CITENT_UN_CONTACT` : sans les devis, la liste serait fausse).
  const [activites, setActivites] = useState<LectureActivites | null>(null)
  // Le dossier que la vue affiche, pour qu'une relecture lancée sous un dossier quitté depuis ne s'inscrive pas.
  const dossierAffiche = useRef(dossierId)

  // La première lecture, et celle d'un autre dossier : une réponse arrivée après un changement de dossier ne s'inscrit pas
  // (`annule`), si bien que la plus lente n'écrit jamais en dernier.
  useEffect(() => {
    let annule = false
    dossierAffiche.current = dossierId
    lireLesContacts(dossierId).then(
      (lu) => { if (!annule) setLecture({ cle: dossierId, lu }) },
      (e: unknown) => { if (!annule) setLecture({ cle: dossierId, echec: e }) },
    )
    return () => { annule = true }
  }, [dossierId])

  // L'activité des contacts, lue à part, sous la même garde : rien avant le drapeau (la colonne des devis n'est pas en base).
  useEffect(() => {
    if (!DEVIS_CITENT_UN_CONTACT) return
    let annule = false
    lireLesActivitesDesContacts(dossierId).then(
      (lu) => { if (!annule) setActivites({ cle: dossierId, lu }) },
      (e: unknown) => { if (!annule) setActivites({ cle: dossierId, echec: e }) },
    )
    return () => { annule = true }
  }, [dossierId])

  // La relecture d'après une écriture : les gestes sont sous verrou, deux relectures ne se croisent donc pas.
  // Rend la liste relue (nulle quand elle n'a pas pu l'être, ou qu'un autre dossier ou une relecture plus récente l'a dépassée) :
  // une création dont la réponse s'est perdue se juge sur elle (`creationCoupee`).
  async function relire(): Promise<LectureDesContacts | null> {
    const courante = commencerRelire()
    try {
      const lu = await lireLesContacts(dossierId)
      if (!courante()) return null
      if (dossierAffiche.current === dossierId) setLecture({ cle: dossierId, lu })
      return lu
    } catch (e) {
      if (!courante()) return null
      if (dossierAffiche.current === dossierId) {
        setLecture({ cle: dossierId, echec: e })
      }
      return null
    }
  }

  // Le verrou des quatre gestes. Posé avant le `try` : dans le `try`, le `return` du deuxième clic sortirait par le `finally`
  // et relâcherait le verrou du PREMIER, encore en cours.
  //
  // `surCoupure` : une création dont la réponse s'est perdue (connexion coupée) se juge sur la liste que la relecture rend, AVANT
  // que le verrou ne soit relâché — la base a peut-être écrit, et un second clic sur la même saisie créerait un doublon.
  //
  // `surRefus` : un refus RENDU par la base (jamais une coupure), jugé sur la même liste relue, avant que le verrou ne tombe.
  async function sousVerrou(
    repli: string, ecrire: () => Promise<string>, surCoupure?: (relue: LectureDesContacts | null) => void,
    surRefus?: (erreur: unknown, relue: LectureDesContacts | null) => void,
  ): Promise<boolean> {
    if (gesteEnCours.current) return false
    gesteEnCours.current = true
    setOccupe(true)
    setErreur(null)
    setMessage(null)
    let reussi = false
    let coupe = false
    let refus: { erreur: unknown } | null = null
    try {
      setMessage(await ecrire())
      reussi = true
    } catch (e) {
      // Le refus de la base se lit sous ses mots, réécrits pour le client quand ils parlent du « dossier » ; une connexion coupée
      // se dit telle, le geste peut-être fait (`refusDUnGesteDesVentes`).
      coupe = estUneCoupureDuReseau(e)
      if (!coupe) refus = { erreur: e }
      setErreur(dire(refusDUnGesteDesVentes(e, repli)))
    } finally {
      const relue = await relire()
      if (coupe && surCoupure) surCoupure(relue)
      if (refus && surRefus) surRefus(refus.erreur, relue)
      gesteEnCours.current = false
      setOccupe(false)
    }
    return reussi
  }

  // Ce que la relecture d'une création coupée a tranché : faite (la fenêtre se ferme, l'écran le dit), absente (la fenêtre reste, la
  // saisie se refait), inconnue (la fenêtre se ferme sur la phrase « peut-être enregistré » : rien ne se refait avant d'avoir regardé
  // la liste).
  function creationCoupee(
    objet: 'client' | 'import', avant: ReadonlySet<string>, attendus: number, reconnue: (c: Contact) => boolean, fermer: () => void,
  ) {
    return (relue: LectureDesContacts | null) => {
      const issue = issueDUneCreationCoupee(avant, relue, attendus, reconnue)
      const phrase = phraseDeLaCreationCoupee(issue, objet, espace)
      if (issue === 'faite') { setErreur(null); setMessage(phrase); fermer() }
      else if (issue === 'absente') setErreur(phrase)
      else fermer()
    }
  }

  const courante = lecture?.cle === dossierId ? lecture : null
  if (courante == null) return <p className="muted">Chargement…</p>
  if ('echec' in courante) {
    const dit = motifSelonLEspace(espace, motifDeLaLecture(
      espace === 'client' ? 'Tes clients ne s’affichent pas' : 'Les clients ne s’affichent pas', courante.echec,
    ))
    // Le cabinet se vouvoie, le client se tutoie (contacts#1, relecture adverse du 01/01/2027).
    return <p className="error-text" title={dit.infobulle}>{dit.texte} {espace === 'client' ? 'Rouvre' : 'Rouvrez'} cette vue pour les relire.</p>
  }

  const { lignes: contacts, complete, motif } = courante.lu
  // Aucun geste ne part d'une liste lue en partie.
  const peutEcrire = complete
  const avantRecherche = contactsAffiches(contacts, avecLesRetires)
  const affiches = avantRecherche.filter((c) => correspondALaRecherche(champsDeRechercheContact(c), recherche))
  const info = infoDesSoins(espace, articleExoneration)

  async function enregistrer(saisie: SaisieContact, contact: ContactNomme | null) {
    // Seconde ceinture : le bouton est déjà grisé sous ce refus.
    const refus = refusDeLaSaisieContact(dossierId, articleExoneration, contact ? { nouveau: false, contact } : { nouveau: true }, saisie, contacts)
    if (refus) {
      setErreur(dire(refus.message))
      return
    }
    // Un client NEUF ne se refait pas à l'aveugle : le nom saisi, tel que la base le range (sans blancs aux bords).
    const nom = saisie.nom.trim()
    const ouvert = await sousVerrou('Le client n’a pas pu être enregistré.', async () => {
      const ecrit = await enregistrerContact(dossierId, contact?.id ?? null, avecLaVersionLue(saisieQuiPart(saisie), contact, VERSION_LUE_DES_FICHES_PREVUE))
      // Une saisie de ce fichier n'est jamais liée : la ligne rendue porte son nom, sinon rien ne se nomme.
      return contactNomme(ecrit) ? `Client « ${nomDansUnRefus(ecrit.nom)} » enregistré.` : 'Client enregistré.'
    }, contact === null
      ? creationCoupee('client', new Set(contacts.map((c) => c.id)), 1, (c) => (c.nom ?? '').trim() === nom, () => setFenetre(null))
      : (relue) => modificationCoupee(relue, contact, saisie),
    contact === null ? undefined : (e, relue) => rouvrirSurLeClientRelu(e, relue, contact.id))
    if (ouvert) setFenetre(null)
  }

  // UNE MODIFICATION DONT LA RÉPONSE SE PERD (contacts#2, relecture adverse du 01/01/2027) : la base a pu l'écrire. La fenêtre restait
  // sur la fiche lue AVANT, et un second « Enregistrer » partait sous une version périmée : la base le refusait comme si quelqu'un
  // d'autre avait changé la fiche. La liste relue en entier tranche : la fiche porte la saisie envoyée, la fenêtre se ferme ; elle a
  // changé autrement, la fenêtre repart de la fiche relue ; inchangée, elle reste ; partie, elle se ferme. Non tranchée, rien ne change.
  function modificationCoupee(relue: LectureDesContacts | null, contact: ContactNomme, saisie: SaisieContact) {
    if (relue == null || !relue.complete) return
    const relu = relue.lignes.find((c) => c.id === contact.id) ?? null
    if (relu == null || !contactNomme(relu) || relu.retire_le != null || relu.efface_le != null) {
      setFenetre(null)
      return
    }
    if (relu.modifie_le === contact.modifie_le) return
    if (JSON.stringify(saisieQuiPart(saisieInitialeContact(relu))) === JSON.stringify(saisieQuiPart(saisie))) {
      setErreur(null)
      setMessage(phraseDeLaCreationCoupee('faite', 'client', espace))
      setFenetre(null)
      return
    }
    // jourb-13#1 : la fenêtre se refait sur la fiche relue, et le dit à la place de la phrase de la coupure.
    setFenetre({ contact: relu })
    setErreur(phraseDeLaFicheRelueApresUneCoupure('contact', espace))
  }

  // VERSART-Q1 (derrière `VERSION_LUE_DES_FICHES_PREVUE`) : la base a refusé un client changé depuis sa lecture — sinon
  // l'enregistrement de la fiche entière effaçait ce changement en silence. La fenêtre se rouvre sur le client relu (sa clé suit la
  // version), s'il est dans une liste relue en entier et encore offert ; sinon elle se ferme, et le refus reste dit sous la liste.
  function rouvrirSurLeClientRelu(e: unknown, relue: LectureDesContacts | null, id: string) {
    if (!estLaFicheChangee(e, 'contact')) return
    const relu = relue?.complete ? relue.lignes.find((c) => c.id === id) ?? null : null
    if (relu == null || !contactNomme(relu) || relu.retire_le != null || relu.efface_le != null) {
      setFenetre(null)
      return
    }
    setFenetre({ contact: relu })
    setErreur(phraseDeLaFicheRelue('contact', espace))
  }

  async function basculer(contact: ContactNomme) {
    const { basculer: geste } = gestesDuContact(dossierId, articleExoneration, contact, contacts)
    if (geste.refus) {
      setErreur(dire(geste.refus.message))
      return
    }
    if (geste.geste === 'retirer') {
      await sousVerrou('Le client n’a pas pu être retiré.', async () => {
        await retirerContact(dossierId, contact.id)
        return `Client « ${nomDansUnRefus(contact.nom)} » retiré.`
      })
    } else {
      await sousVerrou('Le client n’a pas pu être repris.', async () => {
        await reprendreContact(dossierId, contact.id)
        return `Client « ${nomDansUnRefus(contact.nom)} » repris.`
      })
    }
  }

  async function effacer(contact: ContactNomme) {
    const { effacer: refus } = gestesDuContact(dossierId, articleExoneration, contact, contacts)
    if (refus) {
      setErreur(dire(refus.message))
      return
    }
    // Le nom est celui d'AVANT l'effacement : la ligne rendue ne porte plus que « Contact effacé le … ».
    const efface = await sousVerrou('Le client n’a pas pu être effacé.', async () => {
      await effacerContact(dossierId, contact.id)
      return `Client « ${nomDansUnRefus(contact.nom)} » effacé.`
    }, (relue) => effacementCoupe(relue, contact))
    if (efface) setAEffacer(null)
  }

  // UN EFFACEMENT DONT LA RÉPONSE SE PERD (sql-12#1, relecture adverse du 01/01/2027) : la base a pu l'écrire. La confirmation restait
  // ouverte sur le client d'avant, son bouton offert, et le second clic recevait « Ce contact est déjà effacé. ». La liste relue en
  // entier tranche : le client y est effacé, la confirmation se ferme et le dit ; il ne l'est pas, elle reste et le geste se refait.
  // Relue en partie, elle se ferme (aucun geste sur une liste partielle), et la phrase « peut-être enregistré » reste dite.
  function effacementCoupe(relue: LectureDesContacts | null, contact: ContactNomme) {
    if (relue == null || !relue.complete) {
      setAEffacer(null)
      return
    }
    const relu = relue.lignes.find((c) => c.id === contact.id) ?? null
    if (relu == null || relu.efface_le != null) {
      setAEffacer(null)
      setErreur(null)
      setMessage(`Client « ${nomDansUnRefus(contact.nom)} » effacé.`)
    }
  }

  async function importer(envoyees: ContactEnvoye[]) {
    // Seconde ceinture : le bouton n'est offert que sur un aperçu sans aucun refus.
    const refus = refusImportContacts(dossierId, articleExoneration, envoyees, contacts)
    if (refus) {
      setErreur(dire(refus.message))
      return
    }
    // Tout ou rien : la relecture montre toutes les lignes du fichier, ou aucune.
    const fait = await sousVerrou('L’import n’a pas pu se faire.', async () => {
      const ids = await importerContacts(dossierId, envoyees)
      return ids.length > 1 ? `${ids.length} clients importés.` : `${ids.length} client importé.`
    }, creationCoupee('import', new Set(contacts.map((c) => c.id)), envoyees.length, () => true, () => setImportOuvert(false)))
    if (fait) setImportOuvert(false)
  }

  // LM3 : les gestes d'une fiche reliée au dossier d'un client, sous le MÊME verrou que ceux des clients. La section a jugé la
  // saisie avant le clic (`refusDeLaSaisieDeFicheLiee`) ; la base juge encore, et son refus se dit sous ses mots.
  async function enregistrerFiche(fiche: FicheLiee | null, envoi: Record<string, string | number | null>, nom: string) {
    return sousVerrou(fiche == null ? 'Le dossier n’a pas pu être relié.' : 'La fiche n’a pas pu être enregistrée.', async () => {
      // VERSART-Q1 : une fiche modifiée donne aussi la version qu'elle a lue (le drapeau levé) ; son refus se dit dans sa fenêtre,
      // sous les mots de la base (« … le relire avant de l'enregistrer »). La fenêtre garde la saisie refusée : c'est en la rouvrant
      // (« Annuler », puis « Modifier ») qu'elle part de la fiche relue — à la différence de la fenêtre d'un client, qui se refait seule.
      await enregistrerFicheLiee(dossierId, fiche?.id ?? null, avecLaVersionLue(envoi, fiche, VERSION_LUE_DES_FICHES_PREVUE))
      return fiche == null ? `Dossier « ${nomDansUnRefus(nom)} » relié.` : `Fiche de « ${nomDansUnRefus(nom)} » enregistrée.`
    })
  }

  async function basculerFiche(fiche: FicheLiee, nom: string) {
    if (fiche.retire_le == null) {
      return sousVerrou('La fiche n’a pas pu être retirée.', async () => {
        await retirerContact(dossierId, fiche.id)
        return `Fiche de « ${nomDansUnRefus(nom)} » retirée.`
      })
    }
    return sousVerrou('La fiche n’a pas pu être reprise.', async () => {
      await reprendreContact(dossierId, fiche.id)
      return `Fiche de « ${nomDansUnRefus(nom)} » reprise.`
    })
  }

  // LM3-Q1 (B) : délier une fiche, à la version lue ; la base y recopie l'identité du dossier à ce jour.
  async function delierFiche(fiche: FicheLiee, nom: string) {
    return sousVerrou('La fiche n’a pas pu être déliée.', async () => {
      await delierFicheLiee(dossierId, fiche.id, fiche.modifie_le ?? null)
      return `Fiche de « ${nomDansUnRefus(nom)} » déliée : elle est désormais saisie à la main.`
    })
  }

  // LM3 : une fenêtre des fiches reliées s'ouvre (l'erreur précédente part) ou se ferme. Stable : la section l'appelle d'un effet.
  function quandUneFicheSOuvre(ouverte: boolean) {
    setFicheOuverte(ouverte)
    if (ouverte) { setErreur(null); setMessage(null) }
  }

  function ouvrirLImport() {
    setErreur(null)
    setMessage(null)
    setImportOuvert(true)
  }

  // Rien ne s'écrit : le fichier se compose ici, depuis la ligne que la liste a lue, et ne part nulle part — ni verrou, ni base.
  function exporterLaFiche(contact: ContactNomme) {
    const nomDuFichier = nomFichierDeLaFiche(contact.nom, aujourdHuiAParis())
    telechargerTexte(nomDuFichier, ficheDuContactCsv(contact))
    setErreur(null)
    setMessage(messageDeLExportDeLaFiche(nomDansUnRefus(contact.nom), nomDuFichier))
  }

  function ouvrir(contact: ContactNomme | null) {
    setErreur(null)
    setMessage(null)
    setFenetre({ contact })
  }

  function proposerLEffacement(contact: ContactNomme) {
    setErreur(null)
    setMessage(null)
    setAEffacer(contact)
  }

  const confirmation = aEffacer ? confirmationDeLEffacement(espace, aEffacer) : null

  // Les clients sans activité depuis trois ans : de lectures toutes revenues entières, au jour de Paris d'aujourd'hui.
  const activitesCourantes = activites != null && activites.cle === dossierId ? activites : null
  const etatSansActivite: 'attente' | 'echec' | 'partielle' | 'lue' = activitesCourantes == null ? 'attente'
    : 'echec' in activitesCourantes ? 'echec' : complete && activitesCourantes.lu.complete ? 'lue' : 'partielle'
  const sansActivite = etatSansActivite === 'lue' && activitesCourantes != null && 'lu' in activitesCourantes
    ? contactsSansActivite(contacts, activitesCourantes.lu.activites, new Date()) : []

  return (
    <>
      <p className="muted" style={{ marginTop: 0 }}>
        {espace === 'client'
          ? 'Le fichier de tes clients : nom, type, adresse, SIREN et SIRET, adresse de facturation électronique, e-mail, délai de '
            + 'paiement et observations. Ton cabinet le lit aussi, et le tient avec toi. Un client se modifie, se retire et se reprend ; '
            + 'tu peux aussi l’effacer : ses données partent, et tes factures gardent leur copie.'
          : 'Le fichier des clients du dossier — ceux à qui son client facture : nom, type, adresse, SIREN et SIRET, adresse de '
            + 'facturation électronique, e-mail, délai de paiement et observations. Le client qui porte la case « Ventes » le lit en '
            + 'entier et le tient avec vous ; « par le client » marque celui qu’il a créé, modifié ou retiré en dernier. Un client se '
            + 'modifie, se retire et se reprend ; il peut aussi s’effacer : ses données partent, et les factures gardent leur copie.'}
      </p>

      {/* EXP58-Q2 : le code de chaque fiche, que la base pose, dit sous son drapeau (la colonne n'existe pas avant la migration). */}
      {CODES_DES_CLIENTS_PREVUS && <p className="muted" style={{ marginTop: 0 }}>{phraseDuCodeClient(espace)}</p>}

      {info && <p className="muted" style={{ marginTop: 0 }}>{info}</p>}

      <BandeauLecturePartielle
        quoi={espace === 'client' ? 'Tes clients' : dire('Les clients du dossier')} accord="lus" motif={complete ? null : (motif ?? 'lecture incomplète')}
        consequence={CONSEQUENCE_PARTIELLE} technique={espace === 'cabinet'}
      />

      <div style={{ marginBottom: 14 }}>
        <BarreRecherche
          valeur={recherche}
          onChange={setRecherche}
          placeholder="Rechercher un nom, un SIREN, un SIRET…"
          affiches={affiches.length}
          total={avantRecherche.length}
        />
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 14 }}>
        <label className="filtre-a-cocher" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <input type="checkbox" checked={avecLesRetires} onChange={(e) => setAvecLesRetires(e.target.checked)} />
          Retirés
        </label>
        {peutEcrire && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {IMPORT_CONTACTS_EXPORTE && (
              <button type="button" className="btn btn-outline btn-sm" disabled={occupe} onClick={ouvrirLImport}>
                Importer des clients
              </button>
            )}
            <button type="button" className="btn btn-primary btn-sm" disabled={occupe} onClick={() => ouvrir(null)}>
              + Nouveau client
            </button>
          </div>
        )}
      </div>
      <p className="muted" style={{ margin: '-8px 0 14px', fontSize: '0.82rem' }}>
        Sans « Retirés », les clients retirés ne se montrent pas ; ils gardent leur SIRET.
      </p>

      {peutEcrire && (
        <p id="contacts-export-phrase" className="muted" style={{ margin: '-8px 0 14px', fontSize: '0.82rem' }}>
          {phraseDeLExportDeLaFiche(espace)}
        </p>
      )}

      {/* Une fenêtre que la lecture partielle masque (`peutEcrire`) ne dit plus son erreur : elle se dit ici, sinon un « peut-être
          enregistré » d'une connexion encore coupée disparaîtrait avec elle. */}
      {!(peutEcrire && (fenetre || aEffacer || importOuvert)) && !ficheOuverte && erreur && <p className="error-text" role="alert">{erreur}</p>}
      {message && <p role="status">{message}</p>}

      <div className="card table-scroll" style={{ padding: 0 }}>
        {affiches.length === 0 ? (
          <div className="empty-state">
            {recherche.trim()
              ? `Aucun client ne correspond à « ${recherche.trim()} ».`
              : !complete ? 'La liste des clients n’a pas pu être lue en entier.'
                // Un contact effacé ne compte pas : sa ligne ne se montre jamais, retirés ou non.
                : contactsAffichables(contacts).length === 0
                  ? (espace === 'client' ? 'Tu n’as encore aucun client.' : 'Aucun client n’est enregistré pour ce dossier.')
                  : 'Aucun client n’est en cours : les clients retirés se montrent avec « Retirés ».'}
          </div>
        ) : (
          // Six colonnes, dont une commande : repliées en fiches sous 860 pixels d'enveloppe, comme les listes voisines.
          <div className="tableau-adaptable">
            <table className="table-empilable table-empilable-en-carte" aria-label="Clients">
              <thead>
                <tr>
                  <th>Nom</th><th>Type</th><th>SIREN / SIRET</th><th>E-mail</th><th>Délai</th>
                  {peutEcrire && <th></th>}
                </tr>
              </thead>
              <tbody>
                {affiches.map((c) => {
                  const gestes = gestesDuContact(dossierId, articleExoneration, c, contacts)
                  const parLeClient = mentionContactParLeClient(acces, c)
                  const identifiant = identifiantAffiche(c)
                  const delai = delaiAffiche(c)
                  return (
                    <tr key={c.id}>
                      {/* Un SEUL enfant : en fiche (téléphone), les enfants d'une cellule se rangent côte à côte de son libellé. */}
                      <td data-libelle="Nom">
                        <div>
                          <div className="nom-fichier">{c.nom}</div>
                          {CODES_DES_CLIENTS_PREVUS && c.code_client !== undefined && (
                            <div className="muted" style={{ fontSize: '0.78rem', marginTop: 2 }}>{LIBELLE_DU_CODE_CLIENT} {c.code_client}</div>
                          )}
                          {(c.retire_le != null || parLeClient) && (
                            <div className="pastilles-empilees" style={{ marginTop: 4 }}>
                              {c.retire_le != null && <span className="badge badge-neutral">Retiré le {formatDate(c.retire_le)}</span>}
                              {parLeClient && (
                                <span className="badge badge-neutral badge-une-ligne" title={parLeClient.titre}>{parLeClient.libelle}</span>
                              )}
                            </div>
                          )}
                          {/* A4-Q4 : un contact rangé avant le passage aux soins se dit tel, et l'effacement est proposé — jamais fait. */}
                          {gestes.soins && <div className="muted" style={{ fontSize: '0.78rem', marginTop: 4 }}>{signalementDesSoins(espace)}</div>}
                        </div>
                      </td>
                      <td data-libelle="Type">{c.type_client ? libelleTypeContact(espace, c.type_client) : '—'}</td>
                      <td data-libelle="SIREN / SIRET">
                        {identifiant ? <span title={identifiant.nom}>{identifiant.valeur}</span> : '—'}
                      </td>
                      <td data-libelle="E-mail">{c.email ? <span className="courriel">{c.email}</span> : '—'}</td>
                      <td data-libelle="Délai">{delai ?? '—'}</td>
                      {peutEcrire && (
                        <td className="td-actions">
                          <button
                            type="button" className="btn btn-outline btn-sm" disabled={occupe || gestes.modifier != null}
                            title={gestes.modifier ? dire(gestes.modifier.message) : undefined} onClick={() => ouvrir(c)}
                          >
                            Modifier
                          </button>
                          <button
                            type="button" className="btn btn-outline btn-sm" disabled={occupe} aria-describedby="contacts-export-phrase"
                            onClick={() => exporterLaFiche(c)}
                          >
                            Exporter la fiche
                          </button>
                          <button
                            type="button" className="btn btn-outline btn-sm" disabled={occupe || gestes.basculer.refus != null}
                            title={gestes.basculer.refus ? dire(gestes.basculer.refus.message) : undefined} onClick={() => basculer(c)}
                          >
                            {gestes.basculer.geste === 'retirer' ? 'Retirer' : 'Reprendre'}
                          </button>
                          <button
                            type="button" className="btn btn-outline btn-sm" disabled={occupe || gestes.effacer != null}
                            title={gestes.effacer ? dire(gestes.effacer.message) : undefined} onClick={() => proposerLEffacement(c)}
                          >
                            Effacer
                          </button>
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {DEVIS_CITENT_UN_CONTACT && (
        <section aria-labelledby="clients-sans-activite-titre" style={{ marginTop: 18 }}>
          <h3 id="clients-sans-activite-titre">Clients sans activité depuis trois ans</h3>
          <p className="muted" style={{ marginTop: 0 }}>
            {espace === 'client'
              ? 'Les clients à qui tu n’as adressé ni facture ni devis depuis trois ans (ou, sans aucun, depuis leur création) : '
                + 'tu peux les effacer, un à un. Rien ne s’efface seul ; tes factures gardent leur copie.'
              : 'Les clients sans facture ni devis depuis trois ans (ou, sans aucun, depuis leur création) : la durée du fichier '
                + 'des clients. Ils sont proposés à l’effacement, un à un ; rien ne s’efface seul, et les factures gardent leur copie.'}
          </p>
          {etatSansActivite === 'attente' && <p className="muted">Chargement…</p>}
          {etatSansActivite === 'echec' && activitesCourantes != null && 'echec' in activitesCourantes && (
            <p className="error-text" role="alert" title={activitesNonLues(activitesCourantes.echec).infobulle}>
              {activitesNonLues(activitesCourantes.echec).texte} La liste ne se dit pas.
            </p>
          )}
          {etatSansActivite === 'partielle' && (
            <BandeauLecturePartielle
              quoi={espace === 'client' ? 'Tes clients, tes factures et tes devis' : 'Les clients, les factures et les devis du dossier'}
              accord="lus"
              motif={!complete ? (motif ?? 'lecture incomplète')
                : activitesCourantes != null && 'lu' in activitesCourantes ? (activitesCourantes.lu.motif ?? 'lecture incomplète') : 'lecture incomplète'}
              consequence={CONSEQUENCE_ACTIVITES_PARTIELLE} technique={espace === 'cabinet'}
            />
          )}
          {etatSansActivite === 'lue' && (sansActivite.length === 0
            ? <p className="muted">Aucun client sans facture ni devis depuis trois ans.</p>
            : (
              <ul aria-label="Clients sans activité depuis trois ans" style={{ paddingLeft: 18 }}>
                {sansActivite.map((s) => {
                  const refus = gestesDuContact(dossierId, articleExoneration, s.contact, contacts).effacer
                  return (
                    <li key={s.contact.id} style={{ marginBottom: 6 }}>
                      <strong>{s.contact.nom}</strong> — {phraseDuContactSansActivite(s, formatDate)}{' '}
                      <button
                        type="button" className="btn btn-outline btn-sm" disabled={occupe || refus != null}
                        title={refus ? dire(refus.message) : undefined} onClick={() => proposerLEffacement(s.contact)}
                      >
                        Effacer
                      </button>
                    </li>
                  )
                })}
              </ul>
            ))}
        </section>
      )}

      {/* LM3 : les fiches reliées aux dossiers des clients, dans le dossier du cabinet seul (la section se tait ailleurs), au
          cabinet seul, sous le drapeau de leur migration ; leurs gestes passent le verrou de la vue. */}
      {FICHES_LIEES_PREVUES && espace === 'cabinet' && (
        <FichesLieesSection
          dossierId={dossierId} contacts={contacts} complete={complete} occupe={occupe} erreur={erreur}
          onEnregistrer={enregistrerFiche} onBasculer={basculerFiche} onDelier={delierFiche} onFenetre={quandUneFicheSOuvre}
        />
      )}

      {fenetre && peutEcrire && (
        <ContactSaisieModal
          // La fenêtre se refait sur le client relu après un refus de version (VERSART-Q1) : sa clé suit la version de la fiche.
          key={fenetre.contact ? `${fenetre.contact.id}|${fenetre.contact.modifie_le ?? ''}` : 'neuf'}
          dossierId={dossierId}
          espace={espace}
          articleExoneration={articleExoneration}
          contact={fenetre.contact}
          contacts={contacts}
          occupe={occupe}
          erreur={erreur}
          onEnregistrer={(saisie) => enregistrer(saisie, fenetre.contact)}
          onClose={() => setFenetre(null)}
        />
      )}

      {importOuvert && peutEcrire && IMPORT_CONTACTS_EXPORTE && (
        <ContactsImportModal
          dossierId={dossierId}
          espace={espace}
          articleExoneration={articleExoneration}
          contacts={contacts}
          occupe={occupe}
          erreur={erreur}
          onImporter={importer}
          onFichierChoisi={() => { setErreur(null); setMessage(null) }}
          onClose={() => setImportOuvert(false)}
        />
      )}

      {aEffacer && confirmation && peutEcrire && (
        <div style={overlayStyle}>
          <CarteDeFenetre fermeture={{ fermer: () => setAEffacer(null), enCours: occupe, saisieModifiee: null }} className="card" role="alertdialog" aria-modal="true" aria-labelledby="contact-effacement-titre" style={{ width: 'min(520px, 92vw)', maxHeight: '92vh', overflowY: 'auto' }}>
            <h2 id="contact-effacement-titre" style={{ marginTop: 0 }}>{confirmation.titre}</h2>
            <p>{confirmation.chapeau}</p>
            <ul>
              {confirmation.partent.map((p) => <li key={p}>{p}</li>)}
            </ul>
            <p>{confirmation.reste}</p>
            {erreur && <p className="error-text" role="alert">{erreur}</p>}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-outline" onClick={() => setAEffacer(null)} disabled={occupe}>Annuler</button>
              <button type="button" className="btn btn-danger" onClick={() => effacer(aEffacer)} disabled={occupe}>
                {occupe ? 'Effacement…' : 'Effacer le client'}
              </button>
            </div>
          </CarteDeFenetre>
        </div>
      )}
    </>
  )
}

const overlayStyle: CSSProperties = {
  position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50, padding: 20,
}
