import { useDeferredValue, useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { anneeDe, aujourdHuiAParis, formatDate, formatMoney } from '../../lib/format'
import type { ArticleExoneration, FactureEmise, StatutTva, TransmissionFacture } from '../../lib/types'
import type {
  DeclarationLue, EncaissementPourContrePassation, EvenementSuperpdpLu, LigneDeFacture, PartLue,
} from '../../lib/encaissementsFactures'
import { resteAEncaisser } from '../../lib/encaissementsFactures'
import {
  RELANCES_EXPORTEES, TAUX_REFINANCEMENT_BCE, derniereRelanceEtSonIssue, penalitesDeRetard, relanceDite, retardDeLaFacture, type RetardDeLaFacture,
} from '../../lib/relances'
import { lireLesRelances, type LectureDesRelances } from '../../lib/relancesLecture'
import PenalitesDeRetard from './PenalitesDeRetard'
import { pastilleDeclaration, pastilleEncaissement } from '../../lib/encaissementsAffichage'
import AnneeTabs, { type ValeurAnnee } from '../../components/AnneeTabs'
import BarreRecherche from '../../components/BarreRecherche'
import { correspondALaRecherche } from '../../lib/recherche'
import { EnTeteTriable, SelecteurDeTri } from '../../components/EnTeteTriable'
import { trierLignes, type ColonneTriable } from '../../lib/triDesTableaux'
import { useTriDuTableau } from '../../lib/useTriDuTableau'
import { ordreDOrigineDesFactures } from '../../lib/ordreDesFactures'
import { useTranchesDuTableau } from '../../lib/useTranchesDuTableau'
import SuiteDuTableau from '../../components/SuiteDuTableau'
import FactureFormModal from './FactureFormModal'
import FactureAvoirModal from './FactureAvoirModal'
import { estUneFactureReprise } from '../../lib/facturesReprises'
import { lireLOriginalDUneReprise, PHRASE_SANS_ORIGINAL } from '../../lib/originalDUneFactureReprise'
import { fermerLOnglet, ouvrirApercuDans, reserverUnOnglet, telechargerDuStockage } from '../../lib/apercu'
import { nomDuFichierDuChemin, seTelechargeAuLieuDOuvrir } from '../../lib/originalATelecharger'
import { reprisesAuClientPrevues } from '../../lib/reprisesAuClient'
import { TITRE_AVOIR_D_UNE_REPRISE } from '../../lib/avoirDUneFactureReprise'
import MenuDeLigne, { type EntreeDeMenuDeLigne } from '../../components/MenuDeLigne'
import FactureApercu from './FactureApercu'
import TransmissionFactureModal from './TransmissionFactureModal'
import { refusDuDestinataire } from '../../lib/factureCii'
import EncaissementsFactureModal from './EncaissementsFactureModal'
import ImportDesFactures from './ImportDesFactures'
import { IMPORT_DES_FACTURES_OFFERT } from '../../lib/importDesFacturesVue'
import DepotDesHonorairesCard from './DepotDesHonorairesCard'
import HonorairesAFacturerCard from './HonorairesAFacturerCard'
import { HONORAIRES_FACTURES_PREVUS } from '../../lib/honorairesAFacturer'
import { DEPOT_DES_HONORAIRES_PREVU } from '../../lib/depotDesHonoraires'
import ReglementsSection from './ReglementsSection'
import ArticlesVue from './ArticlesVue'
import ContactsVue from './ContactsVue'
import ParametresVue from './ParametresVue'
import DevisVue from './DevisVue'
import { ARTICLES_EXPORTES } from '../../lib/articles'
import { CONTACTS_EXPORTES } from '../../lib/contacts'
import { PARAMETRES_FACTURATION_EXPORTES } from '../../lib/parametresFacturation'
import { ACOMPTES_PREVUS, DEVIS_EXPORTES } from '../../lib/devis'
import {
  SANS_ACOMPTE, acompteDeLaFacture, marqueDeLaFacture, motsDeLaMarque, type AcompteDeLaFacture, type LectureDesAcomptesDesFactures,
} from '../../lib/acomptesDesFactures'
import { lireLesAcomptesDesFactures } from '../../lib/acomptesDesFacturesLecture'
import { badgeClasseStatutSuperpdp, libelleStatutSuperpdp } from '../../lib/superpdpStatuts'
import {
  ETATS_TRANSMISSION, annuleeSurSaPlateforme, libelleCourtCanal, transmissionCourante,
} from '../../lib/transmissionsFactures'
import { lireConnexionPlateforme, type ConnexionPlateformeVue } from '../../lib/receptionPlateforme'
import {
  CONSEQUENCE_ANNULATION, auteurDuStatut, classeStatutLu, libelleStatutLu, statutDeLaPastille,
  type StatutLu,
} from '../../lib/statutsLus'
import { releverEtNommer, type ResultatReleve } from '../../lib/releveStatuts'
import BilanReleveStatuts from './BilanReleveStatuts'
import ConnexionsClient from './ConnexionsClient'
import EnvoyerEmailModal from '../../components/EnvoyerEmailModal'
import { lireLesVentesDuDossier } from '../../lib/ventesLecture'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'
import { messageErreur } from '../../lib/messageErreur'
import { CONNEXION_COUPEE, estUneCoupureDuReseau } from '../../lib/coupureDuReseau'
import { dejaCredite, SUPPRESSION_BROUILLON_EXPORTEE, supprimerBrouillon } from '../../lib/factures'
import { pourLEspace, pourLEspaceSiTexte } from '../../lib/espaceVentes'
import { FACTURE_DEJA_PAYEE_PREVUE, avisDeLaRelanceDUneFactureDejaPayee } from '../../lib/factureDejaPayee'
import { ligneDeLaConnexionAvantLaReleve } from '../../lib/auteurDesConnexions'
import { avisDeLaPrestationAFacturer, operationDuBrouillon } from '../../lib/delaiDeFacturation'
import {
  ACCES_EN_COURS, ACCES_SANS_OBJET, AIDE_DU_FILTRE, LIBELLE_DU_FILTRE, emiseParLeClient, etatDuFiltre, pastilleParLeClient,
  type AccesDuDossier,
} from '../../lib/auteursVentes'
import { lireLesAccesDuDossier } from '../../lib/auteursVentesLecture'
import type { ReglageDesVentes } from '../../lib/sourceDeLaVente'
import { lireLeMandataire } from '../../lib/mandataireLecture'
import { lireLesMissionsDuClient } from '../../lib/lettresDeMissionLecture'
import type { LectureDesMissions } from '../../lib/lettresDeMissionVue'
import { lireLesModelesDeNumerotation } from '../../lib/numerotationContinueLecture'
import type { ModeleDeLaSerie } from '../../lib/validationDeLaFacture'
import { serieDeQuiValide, serieDesAvoirsEnMots, type LectureDuMandataire } from '../../lib/mentionsFigeesVue'
import { useDerniereLecture } from '../../lib/derniereLecture'
import { AUCUNE_LIGNE_RETIREE } from '../../lib/versionLue'
import { typo, typoOuRien } from '../../lib/typographie'

// QUI REGARDE (espace client, étape P4a) : le cabinet, depuis l'onglet Factures d'un dossier, qui peut aussi enregistrer
// l'adresse du dossier depuis une facture ; ou le client qui porte la case « Ventes », depuis « Mes ventes › Factures »,
// avec ou sans « Banque » sur la société affichée. Les mêmes gestes, par les mêmes fonctions (P2 et P3 les lui ouvrent) ;
// ceux du cabinet seul retirés, les mots de son espace (lib/espaceVentes.ts). Une propriété OBLIGATOIRE, sans valeur par
// défaut : un écran qui oublierait de dire qui regarde ne compile pas.
// Le cabinet passe aussi le compte de la caisse DU PLAN du dossier, que la fenêtre des encaissements rejoue avant de retirer
// ou de contre-passer des espèces d'une facture source (la relecture de la caisse du 31/10/2026) ; le client ne lit pas la
// caisse.
type QuiRegarde =
  | { espace: 'cabinet'; onAdresseUpdated: (adresse: string, version: string | null) => void; compteCaisse: string }
  | { espace: 'client'; banque: boolean }

type VueDeLOnglet = 'factures' | 'devis' | 'reglements' | 'articles' | 'clients' | 'parametres'

type Props = QuiRegarde & {
  dossierId: string
  dossierNom: string
  dossierSiret: string | null
  dossierAdresse: string | null
  // Le statut de TVA du dossier (lib/statutTva.ts) : la mention proposée sur une facture et les taux admis.
  statutTva: StatutTva | null
  articleExoneration: ArticleExoneration | null
  // Un dossier en franchise ou exonéré qui a un numéro de TVA (la case de l'onglet TVA) : ses factures sans TVA partent.
  numeroTvaAttribue: boolean
  // L'option du dossier pour le paiement de la TVA d'après les débits, que la validation fige sur la facture.
  tvaSurDebits: boolean
  // La source des ventes du dossier, lue avec lui, et ses exercices validés — illisibles chez le client (étape VF8c ;
  // lib/sourceDeLaVente.ts, `reglageDesVentes`) : les fenêtres d'une facture et d'un avoir en disent les refus avant le clic.
  reglageDesVentes: ReglageDesVentes
}

// Facturation du dossier — émet soi-même des factures conformes, en complément de la réception déjà
// en place (Super PDP, voir SuperPdpModal). Une facture validée peut être transmise par une plateforme
// agréée — celle du client ou Super PDP (voir TransmissionFactureModal) — ou, comme avant, simplement
// imprimée/exportée en PDF pour être envoyée manuellement : la transmission électronique n'est jamais
// obligatoire ici (un client particulier, une plateforme pas encore reliée).
// Les colonnes triables de la liste des factures (16/11/2026) : un brouillon sans numéro va en fin, comme toute valeur vide.
const COLONNES_DES_FACTURES: ColonneTriable<FactureEmise>[] = [
  { cle: 'numero', libelle: 'Numéro', type: 'texte', valeur: (f) => f.numero },
  { cle: 'date', libelle: 'Date', type: 'date', valeur: (f) => f.date_emission },
  { cle: 'client', libelle: 'Client', type: 'texte', valeur: (f) => f.tiers_nom },
  { cle: 'montant', libelle: 'Montant TTC', type: 'montant', valeur: (f) => f.montant_ttc },
  { cle: 'statut', libelle: 'Statut', type: 'rang', valeur: (f) => f.statut, ordre: ['brouillon', 'validee'] },
]

export default function FacturesTab(props: Props) {
  const commencerLireConnexion = useDerniereLecture()
  const { dossierId, dossierNom, dossierSiret, dossierAdresse, statutTva, articleExoneration, numeroTvaAttribue, tvaSurDebits, reglageDesVentes, espace } = props
  const dire = (texte: string) => pourLEspace(espace, texte)
  const [factures, setFactures] = useState<FactureEmise[]>([])
  const [lectureIncomplete, setLectureIncomplete] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [anneeFilter, setAnneeFilter] = useState<ValeurAnnee>('toutes')
  const [recherche, setRecherche] = useState('')
  // LA RECHERCHE DIFFÉRÉE (28/11/2026, outils/captures/charge.mjs) : le champ suit la frappe, la liste la suit dans un rendu que
  // React peut interrompre. Elle ne filtre toujours que l'AFFICHAGE.
  const rechercheDifferee = useDeferredValue(recherche)
  // Le tri choisi d'un clic sur un en-tête (16/11/2026) : l'affichage seul, remis à l'ordre d'origine au changement de dossier.
  const { tri, trierPar, choisirTri } = useTriDuTableau(dossierId)
  const [editing, setEditing] = useState<FactureEmise | 'new' | null>(null)
  const [apercu, setApercu] = useState<FactureEmise | null>(null)
  const [avoirDe, setAvoirDe] = useState<FactureEmise | null>(null)
  // La facture qu'on transmet, gardée AVEC son dossier : la fenêtre voit la ligne relue après un envoi (le numéro qu'a rendu Super
  // PDP), pas celle du clic — et, la liste relue sans elle (la connexion coupée, une lecture partielle), celle qu'on a ouverte : la
  // fenêtre reste, avec ce qu'elle vient de dire (relecture adverse du 12/12/2026 ; ouverte par son seul identifiant, elle se
  // fermait, et l'issue inconnue d'un dépôt avec elle).
  const [transmissionDe, setTransmissionDe] = useState<{ dossierId: string; facture: FactureEmise } | null>(null)
  // Les transmissions du dossier, pour dire où en est chaque facture ; la fenêtre relit celles de la sienne.
  const [transmissions, setTransmissions] = useState<TransmissionFacture[]>([])
  const [transmissionsIncompletes, setTransmissionsIncompletes] = useState<string | null>(null)
  const [emailDe, setEmailDe] = useState<FactureEmise | null>(null)
  // LA RELANCE D'UNE FACTURE EN RETARD (étape C5), sous `RELANCES_EXPORTEES` : le journal des relances du dossier, gardé
  // AVEC le dossier lu (la page ne se remonte pas d'un dossier à l'autre), et la facture qu'on relance.
  const [relancesLues, setRelancesLues] = useState<{ dossierId: string; lecture: LectureDesRelances } | null>(null)
  const [relanceDe, setRelanceDe] = useState<FactureEmise | null>(null)
  // Les encaissements des factures (ligne 28.5, étape d3) : de quoi dire, sur chaque facture validée, ce qui en est
  // encaissé. La facture ouverte, gardée AVEC son dossier : la fenêtre relit tout elle-même, sur la facture que la liste a relue en
  // dernier — ou, la liste relue sans elle (la connexion coupée, une lecture partielle), sur celle qu'on a ouverte : la fenêtre
  // reste, avec ce qu'elle vient de dire (relecture adverse du 12/12/2026 ; elle se fermait, et « ce geste est peut-être
  // enregistré » d'une réponse perdue avec elle).
  const [encaissementsDe, setEncaissementsDe] = useState<{ dossierId: string; facture: FactureEmise } | null>(null)
  const [lignesFactures, setLignesFactures] = useState<LigneDeFacture[]>([])
  const [encaissements, setEncaissements] = useState<EncaissementPourContrePassation[]>([])
  const [partsEncaissements, setPartsEncaissements] = useState<PartLue[]>([])
  const [encaissementsIncomplets, setEncaissementsIncomplets] = useState<string | null>(null)
  // Leurs déclarations, et l'historique de Super PDP qui dit une facture refusée (ligne 28.5, étape d4) : de quoi dire,
  // sur chaque facture dont le statut « Encaissée » est dû, ce qui reste à déclarer.
  const [declarations, setDeclarations] = useState<DeclarationLue[]>([])
  const [evenementsSuperpdp, setEvenementsSuperpdp] = useState<EvenementSuperpdpLu[]>([])
  const [declarationsIncompletes, setDeclarationsIncompletes] = useState<string | null>(null)
  // Les statuts du cycle de vie lus sur la plateforme du client (ligne 28.5, étape d7) : le dernier sur chaque facture,
  // et un refus ou un rejet qui éteint « À déclarer ». Le cabinet seul les voit.
  const [statutsLus, setStatutsLus] = useState<StatutLu[]>([])
  const [statutsIncomplets, setStatutsIncomplets] = useState<string | null>(null)
  // La connexion à la plateforme du client, telle que la base la garde (aucun appel à la plateforme) : `undefined` tant
  // qu'elle n'est pas lue ou quand sa lecture a échoué, `null` quand le dossier n'en a pas. Le bouton qui relève les
  // statuts n'existe que si elle existe.
  const [connexion, setConnexion] = useState<ConnexionPlateformeVue | null | undefined>(undefined)
  const [connexionErreur, setConnexionErreur] = useState<string | null>(null)
  const [resultatReleve, setResultatReleve] = useState<ResultatReleve | null>(null)
  const [erreurReleve, setErreurReleve] = useState<string | null>(null)
  const [erreurRelectureReleve, setErreurRelectureReleve] = useState<string | null>(null)
  const [releveOccupe, setReleveOccupe] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  // QUI EST LE CLIENT (étape P4c), au cabinet seul : les accès du dossier, lus UNE fois ici et passés aux fenêtres. Gardés
  // AVEC le dossier pour lequel ils ont été lus : changer de dossier repart en lecture, et une réponse arrivée après ne
  // reconnaît le client de personne d'autre. Dans l'espace du client, rien n'est lu et rien n'est dit « par le client ».
  const [accesLus, setAccesLus] = useState<{ dossierId: string; acces: AccesDuDossier } | null>(null)
  const acces: AccesDuDossier = espace === 'client'
    ? ACCES_SANS_OBJET
    : accesLus?.dossierId === dossierId ? accesLus.acces : ACCES_EN_COURS
  // LE NOM DU CABINET QUE LA FACTURE IMPRIMERA COMME MANDATAIRE (étape P4 ; lib/mandataireLecture.ts), au cabinet seul : lu UNE fois
  // ici, comme la base le lira en validant, et passé aux deux fenêtres qui disent la mention avant le clic. Gardé AVEC le dossier
  // pour lequel il a été lu : changer de dossier repart en lecture (`null`), et une réponse arrivée après ne s'applique pas. Dans
  // l'espace du client, rien n'est lu : la base ne fige aucun mandataire pour lui.
  const [mandataireLu, setMandataireLu] = useState<{ dossierId: string; lu: LectureDuMandataire } | null>(null)
  const mandataire: LectureDuMandataire | null = mandataireLu?.dossierId === dossierId ? mandataireLu.lu : null
  useEffect(() => {
    if (espace !== 'cabinet') return
    let annule = false
    lireLeMandataire(dossierId).then((lu) => { if (!annule) setMandataireLu({ dossierId, lu }) })
    return () => { annule = true }
  }, [dossierId, espace])
  // LES LETTRES DE MISSION DU DOSSIER, sans montant (lib/mandatDeFacturation.ts, OEC-033 et FAC-091), au cabinet seul : le
  // formulaire dit avant le clic qu'aucune lettre en vigueur ne porte le mandat de facturation. Gardées AVEC le dossier lu ;
  // `null` tant qu'elles ne sont pas revenues, et l'avis se tait. Un constat, jamais une garde : la validation n'en dépend pas.
  // Lues à chaque ouverture du formulaire, et seulement là : l'onglet n'appelle rien de plus tant qu'aucune facture ne se rédige.
  const [missionsLues, setMissionsLues] = useState<LectureDesMissions | null>(null)
  const missionsDuDossier = missionsLues?.dossierClientId === dossierId ? missionsLues : null
  const formulaireOuvert = editing !== null
  useEffect(() => {
    if (espace !== 'cabinet' || !formulaireOuvert) return
    let annule = false
    void lireLesMissionsDuClient(dossierId).then((l) => { if (!annule) setMissionsLues(l) })
    return () => { annule = true }
  }, [dossierId, espace, formulaireOuvert])
  // LES MODÈLES DE NUMÉROTATION (A9a), au cabinet seul — la table ne s'ouvre qu'à lui : la série où il valide, que la date
  // d'émission juge avant le clic. Lus en entier et gardés AVEC le dossier lu ; sinon null, et la base juge la série au clic.
  const [modelesLus, setModelesLus] = useState<{ dossierId: string; modeles: readonly ModeleDeLaSerie[] | null } | null>(null)
  useEffect(() => {
    if (espace !== 'cabinet') return
    let annule = false
    lireLesModelesDeNumerotation(dossierId).then((modeles) => { if (!annule) setModelesLus({ dossierId, modeles }) })
    return () => { annule = true }
  }, [dossierId, espace])
  const modelesDeNumerotation = espace === 'cabinet' && modelesLus?.dossierId === dossierId ? modelesLus.modeles : null
  // La case « Émises par le client » : une préférence d'AFFICHAGE, qui ne vaut que sur des accès lus en entier.
  const [filtreClient, setFiltreClient] = useState(false)
  const filtre = etatDuFiltre(acces)
  // La vue : les factures, les règlements de tout le dossier (étape A3), le catalogue d'articles (étape A2a) ou le fichier des
  // clients (étape A4b1).
  const [vue, setVue] = useState<VueDeLOnglet>('factures')
  // LA FACTURE D'ACOMPTE ET LA FINALE D'UN DEVIS (étape P5b5b ; lib/acomptesDesFactures.ts), derrière `ACOMPTES_PREVUS` : les
  // acomptes du dossier, relus avec les factures et gardés AVEC le dossier lu. Drapeau baissé, rien n'est lu, et chaque facture
  // est « sans acompte » : l'onglet d'hier, au caractère près.
  const [acomptesLus, setAcomptesLus] = useState<LectureDesAcomptesDesFactures | null>(null)
  const acomptesCourants = acomptesLus?.dossierId === dossierId ? acomptesLus : null
  const acompteDe = (factureId: string): AcompteDeLaFacture =>
    ACOMPTES_PREVUS ? acompteDeLaFacture(acomptesCourants, factureId) : SANS_ACOMPTE

  // Seule la dernière lecture partie écrit : une relecture plus ancienne, revenue après, ne remplace rien (lib/derniereLecture.ts).
  const commencerLecture = useDerniereLecture()
  // Rend les factures lues : la facture tirée d'un devis s'ouvre sur la liste relue (`ouvrirLaFactureTiree`).
  async function load(): Promise<FactureEmise[]> {
    const courante = commencerLecture()
    setLoading(true)
    // Les lectures de l'onglet, que l'accueil du client compte aussi (lib/ventesLecture.ts) : la suite LÉGALE des
    // factures, leurs transmissions, leurs encaissements, leurs déclarations, l'historique de Super PDP et les statuts lus.
    const [lu, acomptes, relances] = await Promise.all([
      lireLesVentesDuDossier(dossierId),
      ACOMPTES_PREVUS ? lireLesAcomptesDesFactures(dossierId) : null,
      RELANCES_EXPORTEES ? lireLesRelances(dossierId) : null,
    ])
    // Périmée, la lecture rend encore ce qu'elle a lu à qui l'attend (`ouvrirLaFactureTiree`), sans l'écrire à l'écran.
    if (!courante()) return lu.factures
    if (acomptes) setAcomptesLus(acomptes)
    if (relances) setRelancesLues({ dossierId, lecture: relances })
    setFactures(lu.factures)
    setLectureIncomplete(lu.facturesIncompletes)
    setTransmissions(lu.transmissions)
    setTransmissionsIncompletes(lu.transmissionsIncompletes)
    setLignesFactures(lu.lignes)
    setEncaissements(lu.encaissements)
    setPartsEncaissements(lu.parts)
    setEncaissementsIncomplets(lu.encaissementsIncomplets)
    setDeclarations(lu.declarations)
    setEvenementsSuperpdp(lu.evenementsSuperpdp)
    setDeclarationsIncompletes(lu.declarationsIncompletes)
    setStatutsLus(lu.statutsLus)
    setStatutsIncomplets(lu.statutsIncomplets)
    setLoading(false)
    return lu.factures
  }
  useEffect(() => { load() }, [dossierId])

  async function lireConnexion() {
    const courante = commencerLireConnexion()
    const r = await lireConnexionPlateforme(dossierId)
    if (!courante()) return
    setConnexion(r.erreur === null ? r.donnees.connexion : undefined)
    setConnexionErreur(r.erreur)
  }
  // La connexion se lit en base par `plateforme-agreee` (action « statut ») : rien ne part chez la plateforme. Une
  // réponse arrivée après un changement de dossier ne s'écrit pas.
  useEffect(() => {
    let annule = false
    lireConnexionPlateforme(dossierId).then((r) => {
      if (annule) return
      setConnexion(r.erreur === null ? r.donnees.connexion : undefined)
      setConnexionErreur(r.erreur)
    })
    return () => { annule = true }
  }, [dossierId])

  // Les accès du dossier, lus à l'ouverture (la base, jamais une plateforme) : une réponse arrivée après un changement de
  // dossier ne s'écrit pas.
  useEffect(() => {
    if (espace !== 'cabinet') return
    let annule = false
    lireLesAccesDuDossier(dossierId).then((lu) => {
      if (!annule) setAccesLus({ dossierId, acces: lu })
    })
    return () => { annule = true }
  }, [dossierId, espace])

  // LE RELEVÉ DES STATUTS, SUR UN CLIC : la fonction lit la plateforme du client, garde ce qui se rattache à une facture
  // du dossier et rend son bilan. Un verrou posé avant le `try`, relâché dans le `finally` APRÈS la relecture des
  // factures, des statuts et de la connexion : un second clic pendant qu'elle court relirait la plateforme pour rien, et
  // la pastille dirait encore ce qu'elle disait avant.
  const releveEnCours = useRef(false)
  async function relever() {
    if (releveEnCours.current) return
    releveEnCours.current = true
    setReleveOccupe(true)
    setErreurReleve(null)
    setResultatReleve(null)
    setErreurRelectureReleve(null)
    try {
      // Le relevé et sa relecture ont chacun leur `try` (relecture adverse du 13/12/2026) : une relecture qui lève APRÈS un relevé
      // réussi faisait dire « les statuts n'ont pas pu être lus » alors que la plateforme les avait rendus et la base gardés.
      try {
        const r = await releverEtNommer(dossierId, false)
        if (r.erreur !== null) setErreurReleve(r.erreur)
        else setResultatReleve(r.resultat)
      } catch (e) {
        setErreurReleve(messageErreur(e, 'Les statuts de la plateforme n’ont pas pu être lus.'))
        return
      }
      try {
        await Promise.all([load(), lireConnexion()])
      } catch (e) {
        // Le bilan reste dit ; seul l'écran n'a pas relu. `load` a levé avant `setLoading(false)` : la liste reste sur ce qu'elle avait.
        setLoading(false)
        setErreurRelectureReleve(`Les statuts sont lus et gardés, mais l’écran n’a pas pu les relire : ${
          estUneCoupureDuReseau(e) ? CONNEXION_COUPEE : messageErreur(e, 'la lecture a échoué')
        }. La page les montrera une fois rechargée.`)
      }
    } finally {
      releveEnCours.current = false
      setReleveOccupe(false)
    }
  }

  // Le jour à Paris, lu au rendu : une déclaration en retard l'est au jour de la base, pas à celui du chargement.
  const aujourdHui = aujourdHuiAParis()
  // La liste ENTIÈRE du dossier que les deux formulaires jugent la date d'émission contre (rang 18 de la garde, lib/validationDeLaFacture.ts :
  // la plus récente facture validée de la série) ; pas encore revenue, ou lue en partie, aucune — une facture plus récente peut manquer,
  // et la base juge alors au clic.
  const facturesDeLaSerie = loading || lectureIncomplete ? null : factures
  // Le retard d'une facture (étape C5) : sur les factures et les encaissements lus EN ENTIER seulement — le TTC qui
  // reste dû, ni encaissé ni crédité par un avoir. Une liste incomplète ne dit ni « en retard » ni « à jour ».
  const relancesCourantes = relancesLues?.dossierId === dossierId ? relancesLues.lecture : null
  const listesLues = !loading && lectureIncomplete == null && encaissementsIncomplets == null
  // LES GESTES DE LA LISTE, SUR DES FACTURES LUES EN ENTIER SEULEMENT (CLAUDE.md, « Les écrans de l'espace client — règles
  // communes » : lue en partie, refusée ou rompue, l'écran le dit et n'offre AUCUN geste ; relecture du 02/12/2026). Sous une lecture
  // partielle ou refusée de `factures_emises`, « + Nouvelle facture », « Supprimer », « Avoir », « Transmettre », « Encaissements »,
  // « Envoyer par e-mail » et « Relancer » restaient offerts, un brouillon s'ouvrait en saisie : seul « Aperçu » reste, qui ne
  // fait que lire. Les deux espaces : le cabinet aussi juge une suite légale qu'il ne voit pas entière.
  const gestesOfferts = !loading && lectureIncomplete == null
  const retardDe = (f: FactureEmise): RetardDeLaFacture | null => {
    if (!RELANCES_EXPORTEES) return null
    const reste = listesLues
      ? resteAEncaisser({ facture: f, lignes: lignesFactures, encaissements, parts: partsEncaissements }).resteCentimes
        - Math.round(dejaCredite(f.id, factures) * 100)
      : null
    return retardDeLaFacture(f, reste, aujourdHui)
  }
  // La dernière relance dite (« Relancée le … », et son issue inconnue, MAIL-ISSUE-Q2 (A)) ; nulle : jamais relancée.
  const relanceeLe = (factureId: string): string | null => {
    const derniere = relancesCourantes?.complete ? derniereRelanceEtSonIssue(relancesCourantes.relances, factureId) : null
    return derniere === null ? null : relanceDite(derniere)
  }
  const anneesDisponibles = [...new Set(factures.map((f) => anneeDe(f.date_emission)))].sort((a, b) => b - a)
  // Le filtre « Émises par le client » ne touche que l'AFFICHAGE : les pastilles d'encaissement et de déclaration, la liste
  // des avoirs déjà crédités et les fenêtres lisent `factures` en entier. Il n'agit que si les accès sont lus en entier.
  const filtreActif = filtreClient && filtre.disponible
  // L'ordre d'origine, total (lib/ordreDesFactures.ts) : la date, puis le numéro, puis la clé primaire — que le tri par un
  // clic sur l'en-tête rétablit au troisième clic.
  const avantRecherche = ordreDOrigineDesFactures(factures)
    .filter((f) => anneeFilter === 'toutes' || anneeDe(f.date_emission) === anneeFilter)
    .filter((f) => !filtreActif || emiseParLeClient(acces, f))
  const filtered = avantRecherche.filter((f) =>
    correspondALaRecherche([
      f.numero, f.tiers_nom, f.statut, f.date_emission, formatDate(f.date_emission), f.montant_ttc,
      ...(ACOMPTES_PREVUS ? [motsDeLaMarque(marqueDeLaFacture(acompteDe(f.id)))] : []),
    ], rechercheDifferee),
  )
  // LE TRI CHOISI PAR UN CLIC SUR UN EN-TÊTE (16/11/2026) : il n'ordonne que les lignes dessinées — la suite des numéros, les
  // pastilles et les fenêtres lisent `factures` en entier, comme avant.
  const facturesTriees = trierLignes(filtered, COLONNES_DES_FACTURES, tri)
  // Le RENDU par tranches (lib/useTranchesDuTableau.ts) : la suite des numéros, les pastilles et les fenêtres lisent toujours
  // `factures` en entier ; seules les premières lignes se dessinent.
  const tranches = useTranchesDuTableau(facturesTriees, dossierId)

  // Le résultat de la suppression est LU : le `load()` qui suit fait bien réapparaître un brouillon
  // refusé, mais sans un mot, sur un geste que l'opérateur vient de CONFIRMER — le réflexe est alors
  // de reconfirmer, et d'obtenir le même silence (le défaut de `SuperPdpModal.retirer`, corrigé de
  // même sur `SupplementsTab` et `AccesTab`).
  // Par la base, puisque sa fonction y est depuis le 10/10/2026 (`SUPPRESSION_BROUILLON_EXPORTEE`, espace client, étape
  // P2) : le chemin du client, qui rend ce qu'il a supprimé ; directement sous la policy du cabinet si le drapeau
  // redescendait avec elle (le chemin d'avant, gardé et éprouvé tant que son code existe). Un verrou posé
  // avant le `try`, relâché dans le `finally` après la relecture : deux clics du même rendu ne demandent qu'une
  // suppression, et le second ne dit pas « introuvable » d'un brouillon que le premier vient de supprimer.
  const suppressionEnCours = useRef(false)
  async function supprimer(f: FactureEmise) {
    if (suppressionEnCours.current) return
    // La confirmation NOMME le brouillon qui part — son client, sa date, son montant TTC : deux brouillons du même client ne
    // s'y confondent plus (relecture adverse du 12/12/2026).
    if (!window.confirm(
      `Supprimer le brouillon de facture du ${formatDate(f.date_emission)} pour « ${f.tiers_nom} », de ${formatMoney(f.montant_ttc)} TTC ? `
      + 'Cette action est irréversible.',
    )) return
    suppressionEnCours.current = true
    setErreur(null)
    try {
      if (SUPPRESSION_BROUILLON_EXPORTEE) {
        await supprimerBrouillon(dossierId, f.id)
      } else {
        const { data: retire, error: erreurRetrait } = await supabase.from('factures_emises').delete().eq('id', f.id).select('id').maybeSingle()
        const suppressionError = erreurRetrait ?? (retire ? null : AUCUNE_LIGNE_RETIREE)
        if (suppressionError) setErreur(messageErreur(suppressionError, 'Le brouillon n’a pas pu être supprimé.'))
      }
    } catch (e) {
      setErreur(messageErreur(e, 'Le brouillon n’a pas pu être supprimé.'))
    } finally {
      await load()
      suppressionEnCours.current = false
    }
  }

  // Revenir aux factures RELIT leurs listes : la fenêtre des encaissements, ouverte depuis les règlements, a pu écrire, et
  // les pastilles diraient encore ce qu'elles disaient avant.
  function changerDeVue(v: VueDeLOnglet) {
    if (v === vue) return
    setVue(v)
    if (v === 'factures') load()
  }

  // La facture qu'on transmet, telle que la liste l'a relue en dernier, sinon celle qu'on a ouverte.
  const transmise = transmissionDe?.dossierId === dossierId
    ? factures.find((f) => f.id === transmissionDe.facture.id) ?? transmissionDe.facture
    : null
  const encaissee = encaissementsDe?.dossierId === dossierId
    ? factures.find((f) => f.id === encaissementsDe.facture.id) ?? encaissementsDe.facture
    : null

  function ouvrir(f: FactureEmise) {
    if (f.statut === 'validee') setApercu(f)
    else setEditing(f)
  }

  // L'ORIGINAL D'UNE FACTURE REPRISE (FACT-REPRISE-Q1 (A)) : au cabinet, le clic sur sa ligne ouvre le document de l'ancien
  // logiciel, conservé dans le seau des ventes, par lib/apercu.ts seule — le chemin lu jugé contre son dossier
  // (lib/originalDUneFactureReprise.ts), puis de nouveau par `ouvrirApercuDans`. Jamais l'aperçu de l'application.
  const originalEnCours = useRef(false)
  async function ouvrirLOriginal(f: FactureEmise) {
    if (originalEnCours.current) return
    originalEnCours.current = true
    setErreur(null)
    // L'onglet s'ouvre vide ICI, dans le clic, avant la lecture du chemin : après elle, Safari iOS le refuserait (lib/apercu.ts).
    // Il se referme si rien n'est à y montrer ; `ouvrirApercuDans` le referme sur un refus du chemin ou du stockage.
    const onglet = reserverUnOnglet()
    let remis = false
    try {
      // La page se remonte d'un dossier à l'autre (`AnneeProvider key`) : le dossier de ce geste est celui de l'écran.
      const original = await lireLOriginalDUneReprise(dossierId, f.id)
      if (original.etat === 'absent') setErreur(PHRASE_SANS_ORIGINAL)
      else if (original.etat === 'illisible') setErreur(`L’original de la facture reprise n’a pas été ouvert (${original.motif}).`)
      else if (seTelechargeAuLieuDOuvrir(original.chemin)) {
        // Un original CSV ou texte ne s'affiche pas toujours dans un onglet : il se télécharge dans celui-ci, l'onglet réservé refermé.
        fermerLOnglet(onglet)
        remis = true
        const r = await telechargerDuStockage('ventes', original.chemin, 60, dossierId, nomDuFichierDuChemin(original.chemin))
        if (!r.ok) setErreur(r.message)
      } else {
        remis = true
        const r = await ouvrirApercuDans(onglet, 'ventes', original.chemin, 60, dossierId)
        if (!r.ok) setErreur(r.message)
      }
    } finally {
      if (!remis) fermerLOnglet(onglet)
      originalEnCours.current = false
    }
  }

  // LE BROUILLON TIRÉ D'UN DEVIS (étape P6a2) : la vue « Devis » l'a fait tirer par la base ; on revient aux factures, RELUES,
  // et il s'ouvre par le même chemin qu'une facture de la liste. Absent de la liste relue, on le dit, sans rien ouvrir.
  async function ouvrirLaFactureTiree(
    factureId: string, absente = 'Le brouillon de facture tiré du devis n’a pas été relu : il est dans la liste des factures, à ouvrir d’ici.',
  ) {
    setVue('factures')
    setErreur(null)
    const relues = await load()
    const tiree = relues.find((f) => f.id === factureId)
    if (tiree) ouvrir(tiree)
    else setErreur(absente)
  }

  // Les gestes secondaires d'une ligne, rangés sous « … » : les MÊMES conditions, titres et refus que lorsqu'ils étaient des
  // boutons de la ligne ; un geste refusé reste là, désactivé, sa raison écrite sous son libellé. Aperçu et Transmettre restent
  // sur la ligne — sauf « Transmettre » refusé à un particulier ou à un client hors de France, qui passe ici en tête : sur la
  // ligne, désactivé, sa raison n'était qu'en infobulle, qu'un iPhone n'affiche pas et qu'un bouton `disabled` ne laisse pas
  // atteindre au clavier (relecture du 04/12/2026) ; le menu l'écrit et la lie par `aria-describedby`.
  function entreesDuMenu(f: FactureEmise): EntreeDeMenuDeLigne[] {
    const acompte = acompteDe(f.id)
    const entrees: EntreeDeMenuDeLigne[] = []
    const horsPlateforme = gestesOfferts && f.statut === 'validee' ? refusDuDestinataire(f) : null
    if (horsPlateforme != null) {
      entrees.push({ cle: 'transmettre', libelle: 'Transmettre', onClick: () => setTransmissionDe({ dossierId, facture: f }), disabled: true, title: horsPlateforme })
    }
    if (gestesOfferts && f.statut === 'validee' && f.type === 'facture') {
      // Refusée ou rejetée sur sa plateforme, elle s'annule par un avoir INTERNE : le geste le dit, et
      // l'avoir ne se transmettra pas (la fenêtre de transmission et la base le refusent).
      if (statutsIncomplets == null && annuleeSurSaPlateforme(statutsLus, f.id)) {
        entrees.push({
          cle: 'avoir', libelle: 'Avoir interne', onClick: () => setAvoirDe(f),
          title: `Refusée ou rejetée sur sa plateforme : ${CONSEQUENCE_ANNULATION}.`,
          disabled: acompte.etat === 'retenu',
        })
      } else if (acompte.etat === 'retenu') {
        // L'acompte de la facture n'est pas lu : l'avoir d'un acompte ou d'une finale a ses refus, qu'on ne
        // saurait pas dire avant le clic (P5B2-Q3).
        entrees.push({ cle: 'avoir', libelle: 'Avoir', onClick: () => setAvoirDe(f), disabled: true, title: acompte.avis })
      } else {
        entrees.push({ cle: 'avoir', libelle: 'Avoir', onClick: () => setAvoirDe(f) })
      }
    }
    if (gestesOfferts && estUneFactureReprise(f) && f.type === 'facture') {
      // Une facture reprise de l'ancien logiciel (étape A8c6) se corrige par un avoir de l'application ; la
      // fenêtre dit sa série, ce qu'il fige, et les refus de la base pour une reprise.
      entrees.push({ cle: 'avoir-reprise', libelle: 'Avoir', onClick: () => setAvoirDe(f), title: TITRE_AVOIR_D_UNE_REPRISE })
    }
    if (gestesOfferts && (f.statut === 'validee' || (reprisesAuClientPrevues() && estUneFactureReprise(f))) && f.type === 'facture') {
      // Une facture reprise de l'ancien logiciel reçoit ses encaissements d'après la reprise (A8b) : la fenêtre
      // lit ce que sa reprise porte par `reprise_de_la_facture`, au cabinet comme au client « Ventes »
      // (A8C-Q1), le drapeau de la migration `reprises_au_client` levé.
      entrees.push({ cle: 'encaissements', libelle: 'Encaissements', onClick: () => setEncaissementsDe({ dossierId, facture: f }) })
    }
    if (gestesOfferts && f.statut === 'validee') {
      entrees.push({ cle: 'email', libelle: 'Envoyer par e-mail', onClick: () => setEmailDe(f) })
    }
    if (gestesOfferts && retardDe(f)?.etat === 'en_retard' && relancesCourantes?.complete) {
      entrees.push({ cle: 'relance', libelle: 'Relancer', onClick: () => setRelanceDe(f) })
    }
    return entrees
  }

  return (
    <>
      {/* « Factures », « Règlements » (étape A3), « Articles » (étape A2a), « Clients » (étape A4b1) et « Paramètres » (étape
          A5b1) : la liste de tous les encaissements du dossier, le catalogue, le fichier des clients et les paramètres de
          facturation, à côté de celle des factures.
          Une vue à la fois ; revenir aux factures relit leurs pastilles, que la fenêtre ouverte depuis la liste a pu changer. */}
      <div className="segmented segmented-a-la-ligne" role="tablist" aria-label={espace === 'client' ? 'Mes ventes' : 'Factures du dossier'} style={{ marginBottom: 14 }}>
        <button type="button" role="tab" aria-selected={vue === 'factures'} className={vue === 'factures' ? 'active' : ''} onClick={() => changerDeVue('factures')}>
          Factures
        </button>
        {/* « Devis » (étape P6a1) : les devis du dossier, que lit et tient aussi le client « Ventes » — offert seulement quand les
            migrations des devis sont en base (`DEVIS_EXPORTES`) : sans elles, la lecture des tables échouerait. */}
        {DEVIS_EXPORTES && (
          <button type="button" role="tab" aria-selected={vue === 'devis'} className={vue === 'devis' ? 'active' : ''} onClick={() => changerDeVue('devis')}>
            Devis
          </button>
        )}
        <button type="button" role="tab" aria-selected={vue === 'reglements'} className={vue === 'reglements' ? 'active' : ''} onClick={() => changerDeVue('reglements')}>
          Règlements
        </button>
        {/* « Articles » (étape A2a) : le catalogue, que lit et tient aussi le client « Ventes » — offert seulement quand la
            migration des articles est en base (`ARTICLES_EXPORTES`) : sans elle, la lecture de la table échouerait. */}
        {ARTICLES_EXPORTES && (
          <button type="button" role="tab" aria-selected={vue === 'articles'} className={vue === 'articles' ? 'active' : ''} onClick={() => changerDeVue('articles')}>
            Articles
          </button>
        )}
        {/* « Clients » (étape A4b1) : le fichier des clients du client, que lit et tient aussi le client « Ventes » — offert
            seulement quand la migration des contacts est en base (`CONTACTS_EXPORTES`) : sans elle, la lecture de la table échouerait. */}
        {CONTACTS_EXPORTES && (
          <button type="button" role="tab" aria-selected={vue === 'clients'} className={vue === 'clients' ? 'active' : ''} onClick={() => changerDeVue('clients')}>
            Clients
          </button>
        )}
        {/* « Paramètres » (étape A5b1) : les paramètres de facturation du dossier, que lit et tient aussi le client « Ventes » —
            offert seulement quand leur migration est en base (`PARAMETRES_FACTURATION_EXPORTES`) : sans elle, la lecture échouerait. */}
        {PARAMETRES_FACTURATION_EXPORTES && (
          <button type="button" role="tab" aria-selected={vue === 'parametres'} className={vue === 'parametres' ? 'active' : ''} onClick={() => changerDeVue('parametres')}>
            Paramètres
          </button>
        )}
      </div>

      {vue === 'devis' && DEVIS_EXPORTES ? (
        <DevisVue
          espace={espace}
          dossierId={dossierId}
          dossierNom={dossierNom}
          dossierSiret={dossierSiret}
          dossierAdresse={dossierAdresse}
          statutTva={statutTva}
          articleExoneration={articleExoneration}
          numeroTvaAttribue={numeroTvaAttribue}
          onOuvrirFacture={ouvrirLaFactureTiree}
        />
      ) : vue === 'reglements' ? (
        <ReglementsSection
          {...(props.espace === 'cabinet' ? { espace: 'cabinet' as const, acces, compteCaisse: props.compteCaisse } : { espace: 'client' as const, banque: props.banque })}
          dossierId={dossierId}
          statutTva={statutTva}
        />
      ) : vue === 'articles' ? (
        <ArticlesVue
          {...(props.espace === 'cabinet' ? { espace: 'cabinet' as const, acces } : { espace: 'client' as const })}
          dossierId={dossierId}
        />
      ) : vue === 'clients' ? (
        <ContactsVue
          {...(props.espace === 'cabinet' ? { espace: 'cabinet' as const, acces } : { espace: 'client' as const })}
          dossierId={dossierId}
          articleExoneration={articleExoneration}
        />
      ) : vue === 'parametres' ? (
        <ParametresVue
          {...(props.espace === 'cabinet' ? { espace: 'cabinet' as const, acces } : { espace: 'client' as const })}
          dossierId={dossierId}
        />
      ) : (
        <>
          <BandeauLecturePartielle
            quoi="Les factures du dossier"
            motif={lectureIncomplete}
            technique={espace === 'cabinet'}
            consequence={
              espace === 'client'
                ? 'Une facture peut manquer dans la liste et faire croire à un trou dans tes numéros. Recharge la page avant d’en '
                  + 'conclure quoi que ce soit.'
                : 'La suite des numéros est légale : une liste incomplète fait croire à un trou là où il n’y en a pas. Rechargez '
                  + 'la page avant d’en conclure quoi que ce soit.'
            }
          />
          {ACOMPTES_PREVUS && (
            <BandeauLecturePartielle
              quoi="Les acomptes des devis"
              accord="lus"
              motif={acomptesCourants?.etat === 'illisible' ? acomptesCourants.motif : null}
              technique={espace === 'cabinet'}
              consequence={
                espace === 'client'
                  ? 'Aucune facture ne dit donc si elle est une facture d’acompte ou une facture finale, et ni un brouillon ni un '
                    + 'avoir ne t’est proposé : il pourrait être refusé sans que tu saches pourquoi. Recharge la page.'
                  : 'Aucune facture ne dit donc si elle est une facture d’acompte ou une facture finale, et ni un brouillon ni un '
                    + 'avoir ne s’offre : l’application refuserait ce que l’écran ne saurait pas dire avant. Rechargez la page.'
              }
            />
          )}
          <BandeauLecturePartielle
            quoi="Les transmissions des factures"
            motif={transmissionsIncompletes}
            technique={espace === 'cabinet'}
            consequence={
              'Une facture peut paraître jamais transmise alors qu’elle l’a été : seul le statut que Super PDP a posé sur une facture '
              + 'se dit, et aucune ne dit ce qui reste à déclarer de ses encaissements. La fenêtre « Transmettre » relit celles de sa '
              + 'facture avant de proposer un envoi.'
            }
          />
          <BandeauLecturePartielle
            quoi="Les encaissements des factures"
            accord="lus"
            motif={encaissementsIncomplets}
            technique={espace === 'cabinet'}
            consequence={
              'Aucune facture ne dit donc ce qui en est encaissé : une liste tronquée ferait dire « À encaisser » d’une facture '
              + 'payée. La fenêtre « Encaissements » relit ceux de sa facture.'
            }
          />
          <BandeauLecturePartielle
            quoi="Les déclarations des encaissements"
            accord="lues"
            motif={declarationsIncompletes}
            technique={espace === 'cabinet'}
            consequence={
              'Aucune facture ne dit donc ce qui reste à déclarer : une liste tronquée ferait dire « À déclarer » d’un encaissement '
              + 'déjà déclaré. La fenêtre « Encaissements » relit celles de sa facture.'
            }
          />
          <BandeauLecturePartielle
            quoi={dire('Les statuts lus sur la plateforme du client')}
            accord="lus"
            motif={statutsIncomplets}
            technique={espace === 'cabinet'}
            consequence={
              'Aucune facture ne dit donc son dernier statut ni ce qui reste à déclarer : un refus de l’acheteur qu’on ne verrait '
              + 'pas laisserait dire « À déclarer » d’une facture refusée. La fenêtre « Encaissements » relit ceux de sa facture.'
            }
          />
          {/* Le statut de TVA se précise au cabinet : le client ne peut que l'attendre, et le sait avant de rédiger. */}
          {espace === 'client' && statutTva == null && (
            <p className="alerte-tva">Ton cabinet doit d’abord préciser ton statut de TVA : tes factures ne peuvent pas partir.</p>
          )}
          {/* Le cabinet se vouvoie, le client se tutoie (la règle de l'espace) : la phrase se dit dans les deux formes. */}
          <p className="muted" style={{ marginTop: -8, marginBottom: 4 }}>
            Une facture validée reçoit un numéro définitif et n'est plus modifiable —{' '}
            {espace === 'client' ? 'corrige' : 'corrigez'} une erreur par une facture d'avoir plutôt qu'en la rouvrant.
          </p>
          <details className="muted" style={{ marginBottom: 20 }}>
            <summary style={{ cursor: 'pointer' }}>En savoir plus</summary>
            <p style={{ marginTop: 6, marginBottom: 0 }}>
              Le geste « Avoir » du menu « … » d’une ligne crée un avoir dans{' '}
              {serieDesAvoirsEnMots(serieDeQuiValide(espace, props.espace === 'cabinet' ? mandataire : null))}, qui référence
              toujours la facture corrigée. Une fois validée,
              une facture peut être transmise par une plateforme agréée —{' '}
              {espace === 'client' ? 'la tienne, que tu relies dans « Tes plateformes »,' : 'celle du client, reliée dans l\'onglet Justificatifs,'}
              {' '}ou {espace === 'client' ? 'ta plateforme partenaire (Super PDP)' : 'Super PDP'} — ou envoyée par e-mail ; imprimer/enregistrer en PDF
              reste possible si {espace === 'client' ? 'tu préfères l\'envoyer toi-même' : 'vous préférez l\'envoyer vous-même'}.
            </p>
          </details>

          <AnneeTabs annees={anneesDisponibles} valeur={anneeFilter} onChange={setAnneeFilter} />

          <div style={{ marginBottom: 14 }}>
            <BarreRecherche
              valeur={recherche}
              onChange={setRecherche}
              // Court : à 390 px, la phrase d'hier (« Rechercher un numéro, un client, un montant… ») se coupait.
              placeholder="Numéro, client ou montant…"
              affiches={filtered.length}
              total={avantRecherche.length}
            />
          </div>

          {/* Le cabinet seul : « Émises par le client » (étape P4c). Grisée avec sa raison tant que les accès ne sont pas lus en
              entier ; l'aide dit ce que la case reconnaît, et ce qu'elle ne reconnaît plus (un accès retiré). */}
          {espace === 'cabinet' && (
            <div style={{ marginBottom: 14 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <input
                  type="checkbox" checked={filtreActif} disabled={!filtre.disponible} aria-describedby="aide-filtre-client"
                  onChange={(e) => setFiltreClient(e.target.checked)}
                />
                {LIBELLE_DU_FILTRE}
              </label>
              <p id="aide-filtre-client" className="muted" style={{ margin: '4px 0 0', fontSize: '0.82rem' }}>
                {filtre.disponible ? AIDE_DU_FILTRE : filtre.raison}
              </p>
            </div>
          )}

          {gestesOfferts && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 14 }}>
              <button className="btn btn-primary btn-sm" onClick={() => setEditing('new')}>+ Nouvelle facture</button>
            </div>
          )}

          {/* Le client relie lui-même sa plateforme agréée et Super PDP (étape P4b, sous EC-Q4) : la section dit leur état, une
              lecture ratée comprise, et ouvre leurs fenêtres en mode client. Rien ne s'y dit avant la lecture. */}
          {espace === 'client' && (
            <ConnexionsClient
              dossierId={dossierId} connexion={connexion} connexionErreur={connexionErreur} relireConnexion={lireConnexion}
            />
          )}

          {/* La plateforme du client et le cycle de vie de ses factures émises : relevé sur un clic, jamais à l'ouverture. */}
          {connexion && (
            <div className="plateforme-statuts">
              <p>
                {dire('Plateforme du client')} : {connexion.nom} <span className="muted">({connexion.hote})</span> —{' '}
                {connexion.cycle_vie_lu_le
                  ? `statuts des factures émises lus le ${formatDate(connexion.cycle_vie_lu_le)}.`
                  : 'les statuts des factures émises n’ont pas encore été lus.'}
              </p>
              {/* Une connexion réglée par le client (PLAT-AUTEUR-Q1 (A)) : dit au cabinet au-dessus du bouton, rien de refusé. */}
              {espace === 'cabinet' && (() => {
                const ligne = ligneDeLaConnexionAvantLaReleve(connexion)
                return ligne ? <p className="muted" data-avis="connexion-du-client">{ligne}</p> : null
              })()}
              <button type="button" className="btn btn-outline btn-sm" disabled={releveOccupe} onClick={relever}>
                {releveOccupe ? 'Lecture des statuts…' : 'Lire les statuts de la plateforme'}
              </button>
            </div>
          )}
          {/* Une connexion illisible : le client le lit dans « Tes plateformes », au-dessus. */}
          {espace === 'cabinet' && connexionErreur && (
            <p className="muted">
              Plateforme du client : {connexionErreur} Les statuts de ses factures ne se relèvent pas d’ici tant qu’elle n’est pas lue.
            </p>
          )}
          {erreurReleve && <p className="error-text">{typo(dire(erreurReleve))}</p>}
          {resultatReleve && <BilanReleveStatuts resultat={resultatReleve} espace={espace} />}
          {erreurRelectureReleve && <p className="error-text">{typo(dire(erreurRelectureReleve))}</p>}

          {erreur && <p className="error-text">{typoOuRien(pourLEspaceSiTexte(espace, erreur))}</p>}
          {/* Le journal des relances lu en partie ou refusé : ni « Relancée le … » ni « Relancer » — on relancerait sans
              savoir qu'on l'a déjà fait. */}
          {RELANCES_EXPORTEES && relancesCourantes && !relancesCourantes.complete && (
            // Le motif de la base dans la phrase au cabinet seul ; au client, dans l'infobulle (PRAT-Q1 (A), 02/12/2026).
            espace === 'cabinet'
              ? <p className="error-text">{typo(`Les relances déjà envoyées n’ont pas pu être lues (${relancesCourantes.raison}) : « Relancer » n’est pas offert.`)}</p>
              : <p className="error-text" title={relancesCourantes.raison}>{typo('Les relances déjà envoyées n’ont pas pu être lues : « Relancer » n’est pas offert.')}</p>
          )}

          <div className="card table-scroll" style={{ padding: 0 }}>
            {loading ? (
              <p className="muted" style={{ padding: 20 }}>Chargement…</p>
            ) : filtered.length === 0 ? (
              // « Aucune facture » seulement sur une lecture COMPLÈTE : une lecture refusée rend aussi une
              // liste vide, et l'affirmation deviendrait fausse au lieu d'une panne dite — sur la suite de
              // numéros qu'un cabinet doit pouvoir présenter sans trou (même règle que PacksTab).
              <div className="empty-state">
                {recherche.trim()
                  ? `Aucune facture ne correspond à « ${recherche.trim()} ».`
                  : lectureIncomplete ? 'La liste des factures n’a pas pu être lue.'
                    : filtreActif ? 'Aucune facture ni aucun avoir n’a été validé par le client.' : 'Aucune facture.'}
              </div>
            ) : (
              // REPLIÉE EN FICHES SOUS 860 PIXELS D'ENVELOPPE (08/10/2026). Six colonnes — dont une de quatre boutons — ne
              // tiennent pas dans le panneau central quand le volet de droite est ouvert (le cas par défaut sur ordinateur) :
              // la colonne des boutons passait derrière un défilement latéral, et la pastille d'état devenait un disque de
              // quatre lignes. Chaque facture devient une fiche dont toutes les actions sont à portée (voir `.tableau-adaptable`
              // dans index.css). `.card` reste l'enveloppe qui défile et qui arrondit l'en-tête : l'enveloppe adaptable est DANS
              // la carte, et c'est `table-empilable-en-carte` qui rend aux fiches le jeu que la carte, sans marge, ne leur donne pas.
              <div className="tableau-adaptable">
                <SelecteurDeTri colonnes={COLONNES_DES_FACTURES} etat={tri} onChoisir={choisirTri} />
                <table className="table-empilable table-empilable-en-carte">
                  <thead>
                    <tr>
                      <EnTeteTriable colonne="numero" etat={tri} onTrier={trierPar}>Numéro</EnTeteTriable>
                      <EnTeteTriable colonne="date" etat={tri} onTrier={trierPar}>Date</EnTeteTriable>
                      <EnTeteTriable colonne="client" etat={tri} onTrier={trierPar}>Client</EnTeteTriable>
                      <EnTeteTriable colonne="montant" etat={tri} onTrier={trierPar}>Montant TTC</EnTeteTriable>
                      <EnTeteTriable colonne="statut" etat={tri} onTrier={trierPar}>Statut</EnTeteTriable>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {tranches.visibles.map((f) => {
                      const origine = f.facture_origine_id ? factures.find((o) => o.id === f.facture_origine_id) : null
                      const acompte = acompteDe(f.id)
                      const marque = marqueDeLaFacture(acompte)
                      // Une facture reprise de l'ancien logiciel (statut « importee », A8) n'est ni un brouillon ni une facture de
                      // l'application : son clic ouvrait le FORMULAIRE d'un brouillon, « Valider la facture » offert, et sa pastille
                      // disait « Brouillon » (relecture adverse du 12/12/2026). Elle ne s'ouvre pas ; ses gestes restent sous « … ».
                      const reprise = estUneFactureReprise(f)
                      // Au cabinet, la ligne d'une reprise ouvre son original (FACT-REPRISE-Q1 (A)) ; le client ne lit pas les imports.
                      const originalOuvrable = reprise && espace === 'cabinet'
                      const ouvrable = !reprise && (f.statut === 'validee' || gestesOfferts)
                      return (
                        <tr
                          key={f.id} className={ouvrable || originalOuvrable ? 'clickable' : undefined}
                          title={originalOuvrable ? 'Ouvrir l’original de l’ancien logiciel' : undefined}
                          onClick={() => { if (ouvrable) ouvrir(f); else if (originalOuvrable) void ouvrirLOriginal(f) }}
                        >
                          {/* Une `div` par cellule qui porte plusieurs éléments : repliée, la cellule est une rangée flex, et
                              chaque enfant direct y serait une pièce à part — le numéro, la pastille « Avoir » et la facture
                              corrigée écartés au bout de la rangée. */}
                          <td data-libelle="Numéro">
                            <div>
                              {/* Un numéro (« M2026-0040 ») ne se coupe pas au tiret : la colonne des boutons l'étroitait à deux lignes. */}
                              <span style={{ whiteSpace: 'nowrap' }}>{f.numero ?? '—'}</span>
                              {marque && <>{' '}<span className="badge badge-neutral">{marque}</span></>}
                              {f.type === 'avoir' && (
                                <>
                                  {' '}<span className="badge badge-neutral">Avoir</span>
                                  <div className="muted" style={{ fontSize: '0.78rem' }}>→ {origine?.numero ?? f.facture_origine_id?.slice(0, 8)}</div>
                                </>
                              )}
                            </div>
                          </td>
                          <td data-libelle="Date">{formatDate(f.date_emission)}</td>
                          <td data-libelle="Client">{f.tiers_nom}</td>
                          <td data-libelle="Montant TTC">{formatMoney(f.montant_ttc)}</td>
                          <td data-libelle="Statut">
                            <div className="pastilles-empilees">
                              {f.statut === 'validee'
                                ? <span className="badge badge-ok">Validée</span>
                                : reprise
                                  ? <span className="badge badge-neutral" title="Reprise de l’ancien logiciel">Reprise</span>
                                  : <span className="badge badge-warning">Brouillon</span>}
                              {/* L'opération réalisée dont la facture attend encore (CGI, art. 289, I-3 ; lib/delaiDeFacturation.ts,
                                  FAC-014) : un fait de la ligne, dit sur toute lecture ; muet sur un acompte ou un brouillon dont on ne
                                  sait pas encore s'il en est un. */}
                              {(() => {
                                const etat = acompte.etat
                                const avis = avisDeLaPrestationAFacturer(
                                  f.statut, operationDuBrouillon(f, etat === 'acompte' || etat === 'retenu'), aujourdHui,
                                )
                                return avis
                                  ? <span className="badge badge-warning badge-une-ligne" title={dire(avis.phrase)}>{avis.libelle}</span>
                                  : null
                              })()}
                              {/* « Par le client » : discrète, au cabinet seul, et seulement sur des accès lus en entier. */}
                              {(() => {
                                const pastille = pastilleParLeClient(acces, f)
                                return pastille ? <span className="badge badge-neutral badge-une-ligne" title={pastille.titre}>{pastille.libelle}</span> : null
                              })()}
                              {f.statut === 'validee' && (() => {
                                // Lues en partie, les transmissions ne disent rien (relecture adverse du 12/12/2026) : la plus
                                // ancienne lue dirait « Refusée au dépôt » d'une facture que la suivante, non lue, a fait accepter.
                                // Le statut que Super PDP a posé sur la facture elle-même reste dit, plus bas.
                                const courante = transmissionsIncompletes == null ? transmissionCourante(transmissions, f.id) : null
                                // Partie par Super PDP, la facture a un cycle de vie que Super PDP rend (reçue, refusée par
                                // l'acheteur, encaissée…) : il en dit plus que l'état de sa transmission.
                                if (courante?.canal === 'superpdp' && f.superpdp_dernier_statut) {
                                  return (
                                    <span className={`badge badge-une-ligne ${badgeClasseStatutSuperpdp(f.superpdp_dernier_statut)}`}>
                                      Super PDP · {libelleStatutSuperpdp(f.superpdp_dernier_statut)}
                                    </span>
                                  )
                                }
                                if (courante) {
                                  return (
                                    <span className={`badge badge-une-ligne ${ETATS_TRANSMISSION[courante.etat].badge}`}>
                                      {dire(libelleCourtCanal(courante))} · {ETATS_TRANSMISSION[courante.etat].libelle}
                                    </span>
                                  )
                                }
                                // Partie par Super PDP avant que chaque envoi laisse sa transmission.
                                return f.superpdp_invoice_id ? (
                                  <span className={`badge badge-une-ligne ${badgeClasseStatutSuperpdp(f.superpdp_dernier_statut)}`}>
                                    Super PDP · {f.superpdp_dernier_statut ? libelleStatutSuperpdp(f.superpdp_dernier_statut) : '…'}
                                  </span>
                                ) : null
                              })()}
                              {/* Le cycle de vie lu sur la plateforme du client : le dernier statut, ou le refus s'il y en a un.
                                  Rien sur une lecture incomplète : un refus manquant laisserait lire un statut trompeur. */}
                              {f.statut === 'validee' && statutsIncomplets == null && (() => {
                                const s = statutDeLaPastille(statutsLus, f.id)
                                if (!s) return null
                                const auteur = auteurDuStatut(s.createur_role)
                                return (
                                  <span
                                    className={`badge badge-une-ligne ${classeStatutLu(s.code)}`}
                                    title={`Lu sur ${s.hote} le ${formatDate(s.lu_le)}${auteur ? `, posé par ${auteur}` : ''}`}
                                  >
                                    {dire(`Cycle de vie · ${libelleStatutLu(s.code)}`)}
                                  </span>
                                )
                              })()}
                              {/* Rien sur une lecture incomplète : « À encaisser » serait une affirmation que la liste ne
                                  permet pas — celle des factures comprise, qui porte ses avoirs. ENC-Q1 (A) : sur toute facture
                                  validée, même quand le statut « Encaissée » est sans objet, ses avoirs déduits. */}
                              {encaissementsIncomplets == null && lectureIncomplete == null && (() => {
                                const pastille = pastilleEncaissement(f, lignesFactures, encaissements, partsEncaissements, factures)
                                return pastille ? <span className={`badge badge-une-ligne ${pastille.classe}`}>{pastille.libelle}</span> : null
                              })()}
                              {/* Ce qui reste à DÉCLARER, une seconde pastille : un fait (l'encaissement) et une obligation (sa
                                  déclaration) ne partagent pas une couleur. Rien si une seule des listes dont elle dépend est
                                  incomplète. */}
                              {encaissementsIncomplets == null && declarationsIncompletes == null && transmissionsIncompletes == null
                                && statutsIncomplets == null && (() => {
                                const pastille = pastilleDeclaration(
                                  dossierId, f, lignesFactures, encaissements, declarations, transmissions, evenementsSuperpdp,
                                  statutsLus, statutTva, aujourdHui,
                                )
                                return pastille ? <span className={`badge badge-une-ligne ${pastille.classe}`}>{pastille.libelle}</span> : null
                              })()}
                              {/* En retard, et relancée le … : déduite du journal des e-mails, rien d'autre ne la garde. */}
                              {(() => {
                                const retard = retardDe(f)
                                if (retard?.etat !== 'en_retard') return null
                                const le = relanceeLe(f.id)
                                return (
                                  <>
                                    <span className="badge badge-danger badge-une-ligne">En retard — {retard.jours} j</span>
                                    {le && <span className="badge badge-neutral badge-une-ligne">{le}</span>}
                                  </>
                                )
                              })()}
                            </div>
                          </td>
                          <td className="td-boutons" onClick={(e) => e.stopPropagation()}>
                            <div className="gestes-ligne">
                              {gestesOfferts && f.statut === 'brouillon' && (
                                <button className="btn btn-danger btn-sm" onClick={() => supprimer(f)}>Supprimer</button>
                              )}
                              {f.statut === 'validee' && (
                                <button className="btn btn-outline btn-sm" onClick={() => setApercu(f)}>Aperçu</button>
                              )}
                              {/* Un particulier, un client hors de France : « Transmettre » refusé avant le clic (la raison de
                                  `refusEmission`, démonstration rejouée, 04/12/2026) ne s'offre pas ici, il passe au menu « … »
                                  comme entrée refusée, sa raison écrite (`entreesDuMenu`). */}
                              {gestesOfferts && f.statut === 'validee' && refusDuDestinataire(f) == null && (
                                <button className="btn btn-outline btn-sm" onClick={() => setTransmissionDe({ dossierId, facture: f })}>Transmettre</button>
                              )}
                              <MenuDeLigne
                                libelle={`Autres gestes de la facture ${f.numero ?? ''}`.trim()}
                                entrees={entreesDuMenu(f)}
                              />
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
                <SuiteDuTableau restantes={tranches.restantes} afficherLaSuite={tranches.afficherLaSuite} sentinelle={tranches.sentinelle} />
              </div>
            )}
          </div>

          {/* Les factures de l'ancien logiciel (ligne 51.5, A8d2b) : le cabinet seul, derrière `IMPORT_DES_FACTURES_OFFERT` ;
              baissé, rien n'est lu ni rendu. */}
          {espace === 'cabinet' && IMPORT_DES_FACTURES_OFFERT && (
            <ImportDesFactures dossierId={dossierId} onChange={() => { void load() }} />
          )}
          {/* Le dépôt des honoraires chez le client (ligne 47, LM8) : le dossier du cabinet seul, côté cabinet, derrière
              `DEPOT_DES_HONORAIRES_PREVU` ; baissé, rien n'est lu ni rendu. Il reçoit les factures que l'onglet a lues. */}
          {espace === 'cabinet' && DEPOT_DES_HONORAIRES_PREVU && (
            <DepotDesHonorairesCard dossierId={dossierId} lues={loading ? null : { factures, motif: lectureIncomplete }} />
          )}
          {/* « À facturer » (ligne 47, LM7) : le dossier du cabinet seul, côté cabinet, derrière `HONORAIRES_FACTURES_PREVUS` ;
              baissé, rien n'est lu ni rendu. Il reçoit les factures que l'onglet a lues, et le brouillon créé s'ouvre par le
              chemin d'une facture de la liste relue. */}
          {espace === 'cabinet' && HONORAIRES_FACTURES_PREVUS && (
            <HonorairesAFacturerCard dossierId={dossierId} lues={loading ? null : { factures, motif: lectureIncomplete }}
              onFacturee={() => { void load() }}
              ouvrirLeBrouillon={(id) => { void ouvrirLaFactureTiree(id, 'Le brouillon de la facture d’honoraires n’a pas été relu : il est dans la liste des factures, à ouvrir d’ici.') }} />
          )}
        </>
      )}

      {editing && (
        <FactureFormModal
          {...(props.espace === 'cabinet'
            ? { espace: 'cabinet' as const, onAdresseUpdated: props.onAdresseUpdated, mandataire, missionsDuDossier }
            : { espace: 'client' as const })}
          dossierId={dossierId}
          dossierNom={dossierNom}
          dossierSiret={dossierSiret}
          dossierAdresse={dossierAdresse}
          statutTva={statutTva}
          articleExoneration={articleExoneration}
          numeroTvaAttribue={numeroTvaAttribue}
          tvaSurDebits={tvaSurDebits}
          reglageDesVentes={reglageDesVentes}
          facture={editing === 'new' ? null : editing}
          acompte={editing === 'new' ? SANS_ACOMPTE : acompteDe(editing.id)}
          facturesDeLaSerie={facturesDeLaSerie}
          modelesDeNumerotation={modelesDeNumerotation}
          onClose={() => setEditing(null)}
          onSaved={load}
        />
      )}

      {apercu && (
        <FactureApercu
          facture={apercu}
          dossier={{ statut_tva: statutTva, article_exoneration: articleExoneration, numero_tva_attribue: numeroTvaAttribue }}
          espace={espace}
          onClose={() => setApercu(null)}
        />
      )}

      {avoirDe && (
        <FactureAvoirModal
          {...(props.espace === 'cabinet' ? { espace: 'cabinet' as const, mandataire, missionsDuDossier } : { espace: 'client' as const })}
          dossierId={dossierId}
          factureOrigine={avoirDe}
          // Sur la liste ENTIÈRE du dossier, toutes années confondues : un avoir de l'an prochain crédite la
          // facture de cette année. Lue en partie, on ne sait pas ce qui a été crédité, et c'est la base qui juge.
          credite={lectureIncomplete ? null : dejaCredite(avoirDe.id, factures)}
          facturesDeLaSerie={facturesDeLaSerie}
          modelesDeNumerotation={modelesDeNumerotation}
          acompte={acompteDe(avoirDe.id)}
          reglageDesVentes={reglageDesVentes}
          onClose={() => setAvoirDe(null)}
          onCreated={load}
        />
      )}

      {transmise && (
        <TransmissionFactureModal
          key={transmise.id}
          dossierId={dossierId}
          {...(props.espace === 'cabinet' ? { espace: 'cabinet' as const, acces } : { espace: 'client' as const })}
          facture={transmise}
          statutTva={statutTva}
          articleExoneration={articleExoneration}
          numeroTvaAttribue={numeroTvaAttribue}
          onClose={() => setTransmissionDe(null)}
          onUpdated={load}
        />
      )}

      {encaissee && (
        <EncaissementsFactureModal
          key={encaissee.id}
          {...(props.espace === 'cabinet' ? { espace: 'cabinet' as const, acces, compteCaisse: props.compteCaisse } : { espace: 'client' as const, banque: props.banque })}
          dossierId={dossierId}
          facture={encaissee}
          mouvementImpose={null}
          contrePassationImposee={null}
          statutTva={statutTva}
          onClose={() => setEncaissementsDe(null)}
          onUpdated={load}
        />
      )}

      {relanceDe && (() => {
        const retard = retardDe(relanceDe)
        if (retard?.etat !== 'en_retard' || !relanceDe.date_echeance) return null
        const penalites = penalitesDeRetard({
          typeClient: relanceDe.type_client, mentionsFigees: relanceDe.mentions_figees === true,
          penalitesFigees: relanceDe.penalites ?? null, dateEcheance: relanceDe.date_echeance, aujourdHui,
          resteCentimes: retard.resteCentimes, tauxBce: TAUX_REFINANCEMENT_BCE,
        })
        const avisDejaPayee = FACTURE_DEJA_PAYEE_PREVUE ? avisDeLaRelanceDUneFactureDejaPayee(relanceDe) : null
        return (
          <EnvoyerEmailModal
            espace={espace}
            dossierId={dossierId}
            type="relance_facture"
            factureId={relanceDe.id}
            destinataireInitial={relanceDe.tiers_email}
            titre={`Relancer la facture ${relanceDe.numero ?? ''}`}
            description={espace === 'client'
              ? 'L’e-mail rappelle la facture — son numéro, son montant TTC et son échéance. L’e-mail part dès que tu confirmes.'
              : 'L’e-mail rappelle la facture — son numéro, son montant TTC et son échéance — et part sur ce clic ; il compte dans le journal des e-mails du dossier.'}
            avant={(
              <>
                {/* La facture dite déjà payée (MANQ2Q1-Q7 (A)) : son encaissement à enregistrer, dit avant le clic, rien de refusé. */}
                {avisDejaPayee && <p className="alerte-tva" role="status" data-avis="relance-deja-payee">{pourLEspace(espace, avisDejaPayee)}</p>}
                <PenalitesDeRetard jours={retard.jours} relanceDite={relanceeLe(relanceDe.id)} penalites={penalites} texteFige={relanceDe.penalites ?? null} />
              </>
            )}
            onClose={() => setRelanceDe(null)}
            onSent={load}
            onRelire={load}
          />
        )
      })()}

      {emailDe && (
        <EnvoyerEmailModal
          espace={espace}
          dossierId={dossierId}
          type="facture"
          factureId={emailDe.id}
          destinataireInitial={emailDe.tiers_email}
          titre={`Envoyer la ${emailDe.type === 'avoir' ? 'note d’avoir' : 'facture'} ${emailDe.numero ?? ''} par e-mail`}
          description="Le détail (lignes, montants, mentions légales) est envoyé dans le corps de l'e-mail — sans pièce jointe PDF pour l'instant."
          onClose={() => setEmailDe(null)}
          onSent={load}
          onRelire={load}
        />
      )}
    </>
  )
}
