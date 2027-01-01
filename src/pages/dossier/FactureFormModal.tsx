import { useSaisieModifiee } from '../../lib/clavierDesFenetres'
import ChampNombre from '../../components/ChampNombre'
import { POURCENTAGE_DE_REMISE, PRIX_POSITIF, PRIX_SIGNE, QUANTITE_SIGNEE, TAUX_DE_TVA, nombreAffichable, nombreEnSaisie, refusDesSaisies } from '../../lib/saisieDecimale'
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { calculerLigne, calculerTotaux, enregistrerFacture, lignesSaisies, mentionsLegalesParDefaut } from '../../lib/factures'
import { formatDate, formatMoney, formaterPrixUnitaire } from '../../lib/format'
import { useDateDuJourProposee, useJourDeParis } from '../../lib/jourDeParis'
import type { Article, ArticleExoneration, Contact, FactureEmise, FactureLigne, StatutTva } from '../../lib/types'
import { messageErreur } from '../../lib/messageErreur'
import { montantsOuRien } from '../../lib/montantsDesRefus'
import { venteCoupee } from '../../lib/venteCoupee'
import { estUneCoupureDuReseau } from '../../lib/coupureDuReseau'
import { motifDeLaLecture, motifSelonLEspace } from '../../lib/motifAuClient'
import { LIGNE_ECRITE_ET_SA_VERSION, versionRendue } from '../../lib/versionTenueParLaBase'
import { LIBELLE_NOTES_FACTURE, LIBELLE_NOTES_FACTURE_CLIENT } from '../../lib/droitsAcces'
import { pourLEspace, pourLEspaceSiTexte, refusDUnGesteDesVentes } from '../../lib/espaceVentes'
import { issueDUneCreationCoupee, phraseDeLaCreationCoupee } from '../../lib/creationCoupee'
import { MENTION_FRANCHISE, exonerationDe, manqueMentionTva, mentionTva, refusDeLaMentionTva, refusTauxPositif } from '../../lib/statutTva'
import { ARTICLES_EXPORTES, NATURES_ARTICLE, UNITES_ARTICLE, nomDansUnRefus } from '../../lib/articles'
import { lireLesArticles, type LectureDesArticles } from '../../lib/articlesLecture'
import { enregistrerArticle } from '../../lib/articlesEcriture'
import { VERSION_LUE_DES_FICHES_PREVUE, avecLaVersionLue } from '../../lib/versionLueDesFiches'
import { refusDeLaSaisie, saisieEnvoyee, type SaisieArticle } from '../../lib/articlesVue'
import {
  avecProvenance, ceQueLeChoixRemplace, choixDArticle, enumeration, gestePrixDeLArticle, peutEnregistrerCommeArticle, saisieDeLaLigne,
  garderProvenance, type Provenance,
} from '../../lib/articlesFacture'
import { CONTACTS_EXPORTES, saisieQuiPart, type SaisieContact } from '../../lib/contacts'
import { lireLesContacts, type LectureDesContacts } from '../../lib/contactsLecture'
import { enregistrerContact } from '../../lib/contactsEcriture'
import { libelleTypeContact, refusDeLaSaisieContact } from '../../lib/contactsVue'
import { avisDeLEcheanceAnterieure, avisDuDelaiDePaiement, refusSansEcheance } from '../../lib/echeanceDeLaFacture'
import { teteDeLaConfirmation } from '../../lib/teteDeLaConfirmation'
import { avisDeLaFactureTardive } from '../../lib/delaiDeFacturation'
import { avisDeLaDateDEmissionPassee } from '../../lib/dateDEmissionPassee'
import { avisDeLaNoteAuParticulier } from '../../lib/noteAuParticulier'
import { avisDesRemises } from '../../lib/remisesDeLaFacture'
import {
  REMISES_DES_LIGNES_PREVUES, REMISE_HORS_DE_LA_CHAINE_D_UN_DEVIS, SAISIE_SANS_REMISE, SANS_REMISE, clesDeLaRemise, montantsEnregistres,
  refusDeLaRemiseDeLaLigne, refusDesRemisesNumerotees, remiseDeLaSaisie,
  saisieDeLaRemiseLue, totauxRemises, type RemiseDeLaLigne, type SaisieDeRemise,
} from '../../lib/remiseParLigne'
import {
  ceQueLeChoixDeContactRemplace, choixDeContact, clientEnSaisie, confirmationDuChoixDeContact, contactDeLaProvenance, contactsEnCours,
  echeanceARecalculer, infoDesSoinsDansLaFacture, mentionsAvecLeClient, peutEnregistrerCommeContact, phraseDeLEcheanceARecalculer,
  phraseDuFichierVide, refusDesSoinsDuClient, saisieDuClient, suiviDeLEcheance, type ChoixDeContact, type SuiviDeLEcheance,
} from '../../lib/contactsFacture'
import { jugementDeLaValidation, type ReglageDesVentes } from '../../lib/sourceDeLaVente'
import { MENTIONS_FIGEES_EXPORTEES } from '../../lib/mentionsFigees'
import {
  OPTIONS_DES_REGIMES, champsInternationaux, confirmationInternationale, horsTvaQuiPart, internationaleOuverte,
  internationaleQuiPart, jugementInternational, mentionDuRegimeDite, numeroDeTvaOuvert, saisieInternationaleLue,
  type SaisieInternationaleEcran,
} from '../../lib/factureInternationaleVue'
import {
  ADRESSE_DU_CLIENT_EXIGEE, avisDuStatutDeTva, refusDeLAdresseDuClient, refusDeLaDateDEmission, refusDeLaLigneAZero,
  refusDuStatutDeTva, refusDuTotalNegatif, refusSansDateDEmission, type FactureDeLaSerie, type ModeleDeLaSerie,
} from '../../lib/validationDeLaFacture'
import { chronologieDuDossierAvantLeClic } from '../../lib/signeEtChronologieALaValidation'
import {
  PROVENANCE_VIDE, confirmationDesMentions, jugementDesMentions, provenanceDeLArticle, provenanceDeLaLigneLue,
  provenanceQuiPart, refusSansPenalites, sansPhraseDeRetard,
  serieDeQuiValide, type LectureDeLaValidation, type LectureDuMandataire, type ProvenanceDeLigne,
} from '../../lib/mentionsFigeesVue'
import { lireCeQueLaValidationFige } from '../../lib/mentionsFigeesLecture'
import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'
import { ACOMPTES_PREVUS } from '../../lib/devis'
import {
  LIGNES_D_ACOMPTE_FIGEES, confirmationDeLaValidation, refusDeLaValidationDeLAcompte, refusDeLaValidationDeLaFinale,
  type AcompteDeLaFacture,
} from '../../lib/acomptesDesFactures'
import ArticleChoixModal from './ArticleChoixModal'
import ArticleSaisieModal from './ArticleSaisieModal'
import ConfirmationArticle from './ConfirmationArticle'
import ContactChoixModal from './ContactChoixModal'
import { FICHES_LIEES_PREVUES, contactNomme, estFicheLiee, type ContactNomme } from '../../lib/fichesLiees'
import { lireLesIdentitesDesFichesLiees, type LectureDesIdentites } from '../../lib/fichesLieesLecture'
import { fichesLieesAChoisir, ligneDesFichesTues, type FicheLieeAChoisir } from '../../lib/fichesLieesVue'
import ContactSaisieModal from './ContactSaisieModal'
import {
  apercuDeTransmission, bonDeCommandeOuvert, livraisonOuverte, mentionsAEnregistrer, refusDesMentions, saisieDesMentions,
  sirenDuSiret, sirenOuvert, siretAEnregistrer, versEntreprise, type ApercuTransmission, type SaisieMentions,
} from '../../lib/mentionsFacture'
import { useDerniereLecture } from '../../lib/derniereLecture'
import { avisDuMandatDeFacturation } from '../../lib/mandatDeFacturation'
import {
  FACTURE_DEJA_PAYEE_PREVUE, caseDejaPayeeOfferte, champDeLaCaseDejaPayee, confirmationDeLaCaseDejaPayee, phraseDeLaCaseDejaPayee,
} from '../../lib/factureDejaPayee'
import type { LectureDesMissions } from '../../lib/lettresDeMissionVue'
import { useFocusDeLaFenetre, useFocusRenduALaFermeture } from '../../lib/focusApresGeste'

// L'unité, la référence et la nature de la ligne (étape A7b) : ce qu'un article lui apporte, modifiable ; une ligne saisie à
// la main les choisit. Elles ne partent que derrière `MENTIONS_FIGEES_EXPORTEES`.
interface LigneEdit extends ProvenanceDeLigne {
  id?: string // absent = ligne pas encore enregistrée
  // L'identité de la ligne DANS CE FORMULAIRE, stable tant qu'elle existe : c'est la clé de sa provenance (l'article qui l'a
  // remplie) et celle de son rendu. Ni l'indice, que le retrait d'une autre ligne déplace, ni `id`, que les lignes neuves n'ont pas.
  cle: string
  designation: string
  quantite: string
  prix_unitaire_ht: string
  taux_tva: string
  // La facture d'acompte que la ligne d'une finale reprend (étape P5b5b) : la ligne ne se retouche ni ne se retire.
  reprise_facture_id?: string
  // La remise de la ligne telle que ses champs la portent (RL3 ; lib/remiseParLigne.ts) : offerte `REMISES_DES_LIGNES_PREVUES` levé
  // seulement, et vide ailleurs.
  remise: SaisieDeRemise
}

// Une ligne d'un brouillon d'acompte TELLE QUE LA BASE L'A ÉCRITE (étape P5b5b) : elle repart telle quelle, la base refusant
// toute retouche des lignes d'un acompte.
type LigneDAcompteLue = Pick<FactureLigne, 'designation' | 'quantite' | 'prix_unitaire_ht' | 'taux_tva' | 'unite' | 'reference' | 'article_id' | 'nature'>

// La lecture des articles, gardée avec le dossier pour lequel elle a été faite : lue, ou ratée avec son motif.
// L'échec garde l'erreur elle-même : sa phrase dépend de l'espace, son message de la base n'est dit qu'au cabinet (PRAT4-Q1).
type LectureArticles = { cle: string; lu: LectureDesArticles } | { cle: string; echec: unknown }

// La fenêtre d'article ouverte, une seule à la fois : le choix, la saisie d'un article neuf tiré d'une ligne, et les deux
// confirmations (remplacer une ligne déjà saisie, mettre l'article à ce prix).
type FenetreArticle =
  | { genre: 'choix'; cle: string }
  | { genre: 'saisie'; cle: string; depart: SaisieArticle }
  | { genre: 'remplacer'; cle: string; article: Article; remplace: string[] }
  | { genre: 'prix'; cle: string }

// La lecture des contacts, gardée avec le dossier pour lequel elle a été faite : lue, ou ratée avec son motif.
type LectureContacts = { cle: string; lu: LectureDesContacts } | { cle: string; echec: unknown }

// La fenêtre de client ouverte, une seule à la fois : le choix, la saisie d'un contact neuf tiré du client de la facture, et la
// confirmation d'un remplacement (le client déjà saisi, et ce que le choix en remplace).
type FenetreContact =
  | { genre: 'choix' }
  | { genre: 'saisie'; depart: SaisieContact }
  // La source du choix : un contact du fichier, ou une fiche liée au dossier d'un client (LM3), nommée par l'identité lue.
  | { genre: 'remplacer'; contact: SourceDuChoix; choix: ChoixDeContact; remplace: string[] }

// Ce dont le choix garde la trace : l'identifiant qui part en provenance (`contact_id`) et le nom qui se dit.
type SourceDuChoix = { id: string; nom: string }

const CONSEQUENCE_CONTACTS_PARTIELS = 'Aucun client ne peut donc être choisi ni enregistré d’ici : une liste tronquée dirait « libre » '
  + 'un SIRET déjà pris.'

const CONSEQUENCE_ARTICLES_PARTIELS = 'Aucun article ne peut donc être choisi ni enregistré d’ici : une liste tronquée dirait « libre » '
  + 'une référence déjà prise.'

// Le taux d'une ligne neuve suit le statut de TVA du dossier : 20 % pour un redevable, qui facture la TVA, 0 % pour
// les autres. Une ligne d'un redevable à 0 % par défaut partait chez la plateforme avec le motif de la franchise.
function ligneVide(statut: StatutTva | null, cle: string): LigneEdit {
  return {
    cle, designation: '', quantite: '1', prix_unitaire_ht: '', taux_tva: statut === 'redevable' ? '20' : '0', ...PROVENANCE_VIDE,
    remise: SAISIE_SANS_REMISE,
  }
}

// QUI RÉDIGE LA FACTURE (espace client, étape P4a) : le cabinet, qui peut aussi enregistrer l'adresse de l'émetteur comme
// celle du dossier, ou le client « Ventes », qui ne le peut pas — l'adresse du dossier, c'est le cabinet qui la renseigne.
// Le reste est le même formulaire, par la même fonction (`enregistrer_facture`, ouverte au client par P2).
// Le cabinet passe aussi le nom du cabinet du dossier (étape P4 ; lib/mandataireLecture.ts), que sa validation fige comme mandataire et
// que la facture imprime : `null` tant que la lecture n'est pas revenue, et la validation attend. Le client n'en a pas.
// Et les lettres de mission du dossier, sans montant (lib/mandatDeFacturation.ts, OEC-033 et FAC-091) : `null` tant que la
// lecture n'est pas revenue. Sans valeur par défaut : le formulaire dit avant le clic qu'aucune lettre en vigueur ne porte le
// mandat de facturation, un constat qui ne retient rien.
type QuiRedige =
  | {
    espace: 'cabinet'; onAdresseUpdated: (adresse: string, version: string | null) => void; mandataire: LectureDuMandataire | null
    missionsDuDossier: LectureDesMissions | null
  }
  | { espace: 'client' }

type Props = QuiRedige & {
  dossierId: string
  dossierNom: string
  dossierSiret: string | null
  dossierAdresse: string | null
  // Le statut de TVA du dossier (lib/statutTva.ts), qui décide de la mention proposée et des taux admis.
  statutTva: StatutTva | null
  articleExoneration: ArticleExoneration | null
  // Un dossier en franchise ou exonéré qui a un numéro de TVA (la case de l'onglet TVA) : ses factures sans TVA partent.
  numeroTvaAttribue: boolean
  // L'option du dossier pour le paiement de la TVA d'après les débits : la validation la fige sur la facture.
  tvaSurDebits: boolean
  // La source des ventes du dossier (étape VF8c ; lib/sourceDeLaVente.ts, `reglageDesVentes`), lue par l'écran qui ouvre le
  // formulaire avec le dossier et ses exercices validés — ceux-ci illisibles chez le client. Sans valeur par défaut : un écran
  // qui oublierait de la lire ne compile pas, et une facture source se validerait sans que ses refus se disent avant.
  reglageDesVentes: ReglageDesVentes
  // Les factures et les avoirs du dossier tels que l'onglet les a lus, que la date d'émission est jugée contre (rangs 17 et 18 de
  // la garde, lib/validationDeLaFacture.ts) ; null quand la liste n'est pas lue en entier. Sans valeur par défaut : un écran
  // qui l'oublierait ne compile pas, et la base ne dirait ses refus de date qu'au clic.
  facturesDeLaSerie: readonly FactureDeLaSerie[] | null
  // Les modèles de numérotation du dossier (A9a), lus EN ENTIER par l'onglet du cabinet ; null ailleurs — l'espace client ne
  // les lit pas — ou sur une lecture partielle : la date ne se juge alors que contre l'avenir, et la base juge la série au clic.
  modelesDeNumerotation: readonly ModeleDeLaSerie[] | null
  facture: FactureEmise | null // null = nouvelle facture ; jamais une facture déjà validée (voir FacturesTab)
  // Ce qu'est le brouillon (étape P5b5b ; lib/acomptesDesFactures.ts) : une facture d'acompte, une finale, ou ni l'une ni
  // l'autre (`SANS_ACOMPTE`, passé explicitement : une facture neuve, et toute facture drapeau baissé). Obligatoire.
  acompte: AcompteDeLaFacture
  onClose: () => void
  // Relit la liste de l'onglet ; attendue avant que la fenêtre ne relâche son verrou après une réponse perdue.
  onSaved: () => void | Promise<unknown>
}

// Formulaire de brouillon de facture — jamais ouvert sur une facture déjà validée (voir FacturesTab,
// qui ouvre FactureApercu à la place dans ce cas) : toute la logique ici suppose qu'on peut encore
// tout modifier librement. "Valider" attribue le numéro définitif (voir lib/factures.ts) et ferme la
// possibilité de reéditer — geste volontairement séparé d'un simple enregistrement de brouillon.
export default function FactureFormModal(props: Props) {
  const commencerRelireContacts = useDerniereLecture()
  const commencerRelireArticles = useDerniereLecture()
  const { dossierId, dossierNom, dossierSiret, dossierAdresse, statutTva, articleExoneration, numeroTvaAttribue, tvaSurDebits, reglageDesVentes, facture, facturesDeLaSerie, modelesDeNumerotation, onClose, onSaved } = props
  const { espace } = props
  // La lecture ratée des articles ou des clients : la phrase, puis le message de la base au cabinet seul (PRAT4-Q1).
  const lectureRatee = (quoi: 'articles' | 'clients', erreur: unknown) => motifSelonLEspace(espace, motifDeLaLecture(
    `${espace === 'client' ? 'Tes' : 'Les'} ${quoi} ne se lisent pas`, erreur,
  ))
  const { acompte } = props
  // Les lignes du brouillon d'un acompte, lues telles quelles : elles repartent sans retouche (étape P5b5b).
  const [lignesDAcompte, setLignesDAcompte] = useState<LigneDAcompteLue[] | null>(null)
  // Le geste du cabinet seul : retenir l'adresse de l'émetteur comme celle du dossier. Nul pour le client.
  const onAdresseUpdated = props.espace === 'cabinet' ? props.onAdresseUpdated : null
  const [tiersNom, setTiersNom] = useState(facture?.tiers_nom ?? '')
  const [tiersAdresse, setTiersAdresse] = useState(facture?.tiers_adresse ?? '')
  const [tiersSiret, setTiersSiret] = useState(facture?.tiers_siret ?? '')
  // La date proposée est le jour de PARIS, celui que la base juge (rang 17, lib/validationDeLaFacture.ts) : le jour local
  // d'un navigateur en avance sur Paris (Auckland, ou un territoire d'outre-mer, une partie de la journée) serait « à venir »
  // et retiendrait la validation dès l'ouverture du formulaire. Elle SUIT le jour tant qu'on n'y a pas touché
  // (lib/jourDeParis.ts) : un formulaire ouvert la veille, ou le 31 décembre, ne date pas la facture du jour de son ouverture.
  const [dateEmission, setDateEmission, dateEmissionSaisie] = useDateDuJourProposee(facture?.date_emission)
  // Le jour de Paris, relu au retour sur l'onglet et au passage de minuit : celui que jugent les refus de la date, plus bas.
  const jourDeParis = useJourDeParis()
  const [dateEcheance, setDateEcheance] = useState(facture?.date_echeance ?? '')
  // La case « déjà payée » (MANQ2-Q1 (A)) : celle que le brouillon porte ; décochée pour une facture neuve.
  const [dejaPayee, setDejaPayee] = useState(facture?.deja_payee === true)
  const [notes, setNotes] = useState(facture?.notes ?? '')
  // La mention légale SAISIE ; nulle tant qu'on n'y a pas touché (et d'un brouillon qui n'en a pas) : elle se déduit, plus bas.
  const [mentionsLegalesSaisies, setMentionsLegales] = useState<string | null>(facture?.mentions_legales ?? null)
  const [emetteurAdresse, setEmetteurAdresse] = useState(facture?.emetteur_adresse ?? dossierAdresse ?? '')
  const [enregistrerAdresseDossier, setEnregistrerAdresseDossier] = useState(false)
  // Les mentions de la facture électronique (lib/mentionsFacture.ts), reprises du brouillon.
  const [mentions, setMentions] = useState<SaisieMentions>(() => saisieDesMentions(facture))
  // Le compteur des clés de ligne : `l0` est celle de la première ligne.
  const compteurLignes = useRef(1)
  const nouvelleCle = () => `l${compteurLignes.current++}`
  const [lignes, setLignes] = useState<LigneEdit[]>([ligneVide(statutTva, 'l0')])
  const [chargementLignes, setChargementLignes] = useState(!!facture)
  // Non nul = on ne SAIT PAS ce que cette facture porte comme lignes. Voir l'effet ci-dessous :
  // ce n'est pas la même chose que « elle n'en a aucune », et le formulaire ne doit pas le confondre.
  const [lignesIllisibles, setLignesIllisibles] = useState<string | null>(null)
  const [saving, setSaving] = useState<'brouillon' | 'validation' | null>(null)
  const [error, setError] = useState<string | null>(null)
  // L'article qui a rempli chaque ligne (clé de la ligne → identifiant). Depuis l'étape A7b (`MENTIONS_FIGEES_EXPORTEES`), il part
  // avec la ligne (`article_id`), et une facture rouverte retrouve celui que ses lignes portent ; drapeau baissé, il n'est
  // qu'en mémoire, et une facture rouverte n'en a sur aucune de ses lignes.
  const [provenanceBrute, setProvenance] = useState<Provenance>({})
  // Une ligne retirée perd sa provenance : celle qu'on LIT ne garde que les lignes qui existent, et la clé d'une ligne retirée ne revient jamais.
  const provenance = garderProvenance(provenanceBrute, lignes.map((l) => l.cle))
  // Les articles du dossier, lus EN ENTIER à l'ouverture et relus après chaque écriture ; gardés AVEC le dossier lu.
  const [lectureArticles, setLectureArticles] = useState<LectureArticles | null>(null)
  // Les contacts du dossier, lus EN ENTIER à l'ouverture et relus après chaque écriture ; gardés AVEC le dossier lu (étape A4b2).
  const [lectureContacts, setLectureContacts] = useState<LectureContacts | null>(null)
  const [fenetreContact, setFenetreContact] = useState<FenetreContact | null>(null)
  const [contactOccupe, setContactOccupe] = useState(false)
  const [erreurContact, setErreurContact] = useState<string | null>(null)
  const [messageContact, setMessageContact] = useState<string | null>(null)
  // Le contact qui a rempli le client. Depuis l'étape A7b, il part avec la facture (`contact_id`), et un brouillon rouvert garde
  // le sien ; drapeau baissé, il n'est qu'en mémoire, et une facture rouverte n'en a pas.
  const [contactChoisi, setContactChoisi] = useState<string | null>(MENTIONS_FIGEES_EXPORTEES ? facture?.contact_id ?? null : null)
  // CE QUE LA VALIDATION FIGE (étape A7b) : l'identité du dossier et les versions de ses paramètres, lues EN ENTIER à
  // l'ouverture, gardées AVEC le dossier lu. Rien n'est lu drapeau baissé.
  const [lectureValidation, setLectureValidation] = useState<{ cle: string; lu: LectureDeLaValidation } | null>(null)
  // LA MENTION LÉGALE PROPOSÉE (A7B-Q2, réponse du cabinet du 30/10/2026, relue le 31/10/2026) : tant qu'on n'y a pas touché,
  // elle se DÉDUIT — la TVA seule quand les paramètres en vigueur disent les conditions de retard (un professionnel, et leur
  // texte des pénalités) ou que le client est un particulier (FACT-Q1 (B) : dès le premier rendu, avec ou sans paramètres) ;
  // la phrase d'hier sinon, et tant que leur lecture n'est pas revenue entière (drapeau baissé, elle ne part jamais). Une saisie, même vide, est la sienne : la lecture qui revient ne la
  // remplace pas ; le type du client qui change, tant qu'on n'a pas touché au texte, la refait.
  const lectureDesParametres = lectureValidation?.cle === dossierId ? lectureValidation.lu : null
  // LE CLIENT ÉTABLI HORS DE FRANCE (ligne 28.5, étape e7b ; lib/factureInternationaleVue.ts, sous
  // `FACTURE_INTERNATIONALE_EXPORTEE`) : le pays, le numéro de TVA et le régime de l'opération, que la validation fige. Un
  // brouillon rouvert garde les siens ; drapeau baissé, rien n'est saisi ni ne part (`qp` vaut trois nuls).
  const [international, setInternational] = useState<SaisieInternationaleEcran>(() => saisieInternationaleLue(facture))
  const qp = internationaleQuiPart(international, mentions.typeClient)
  // Une opération que la TVA française ne taxe pas n'imprime pas la mention de TVA du dossier, qui en dirait une autre raison
  // (la garde la refuse) : la mention proposée s'en passe, et elle ne s'exige plus.
  const horsTva = horsTvaQuiPart(qp)
  const mentionsLegales = mentionsLegalesSaisies ?? mentionsLegalesParDefaut(horsTva ? null : statutTva, articleExoneration,
    sansPhraseDeRetard(lectureDesParametres, dossierId, mentions.typeClient))
  // Ce que le choix a retenu de l'échéance (le délai du contact, la date d'émission d'alors) : la date d'émission qui change ensuite
  // le DIT, elle ne recalcule rien d'elle-même.
  const [suiviEcheance, setSuiviEcheance] = useState<SuiviDeLEcheance | null>(null)
  const factureAChange = useSaisieModifiee({ tiersNom, tiersAdresse, tiersSiret, dateEmission: dateEmissionSaisie, dateEcheance, texteLibre: notes, mentionsLegalesSaisies, emetteurAdresse, enregistrerAdresseDossier, mentions, lignes, contactChoisi, international, dejaPayee }, !chargementLignes && lignesIllisibles === null)
  // Le focus, Tab et Échap de la fenêtre (FEN-Q1 : lib/focusApresGeste.ts, lib/clavierDesFenetres.ts).
  const fenetre = useFocusDeLaFenetre<HTMLDivElement>({
    fermer: onClose,
    enCours: saving !== null,
    saisieModifiee: factureAChange ? 'la facture en cours de saisie' : null,
  })
  const dossierAffiche = useRef(dossierId)

  // UNE LECTURE REFUSÉE NE DOIT PAS PASSER POUR « CETTE FACTURE N'A AUCUNE LIGNE ».
  //
  // L'erreur était jetée et `data ?? []` rendait alors une ligne vide, c'est-à-dire exactement le
  // formulaire d'une facture neuve — avec un total à 0,00 € sous un en-tête qui, lui, porte de
  // vrais montants. Or `enregistrerFacture` REMPLACE le jeu de lignes : le seul geste que cet
  // écran propose alors (les retaper) détruit celles qu'on n'a pas su lire, et recalcule l'en-tête
  // sur ce qu'on vient d'inventer.
  //
  // On refuse donc d'ouvrir le formulaire plutôt que d'écraser ce qu'on n'a pas lu — même posture
  // que `packGenerator` sur une lecture partielle. Ce que ça n'attrape pas, et c'est dit plutôt que
  // laissé croire : un refus RLS rend zéro ligne SANS erreur (mesuré, voir lib/informationsDossier).
  useEffect(() => {
    if (!facture) return
    // Une lecture partie pour une facture ou un statut de TVA d'avant ne remplit pas le formulaire d'après (audit des courses
    // du 28/11/2026) : la dernière demandée seule l'écrit.
    let annule = false
    supabase.from('facture_lignes').select('*').eq('facture_id', facture.id).order('ordre').then(({ data, error: lectureError }) => {
      if (annule) return
      if (lectureError) {
        setLignesIllisibles(motifDeLaLecture("Les lignes de cette facture n'ont pas pu être lues", lectureError))
        setChargementLignes(false)
        return
      }
      const l = (data ?? []) as FactureLigne[]
      setLignes(l.length > 0
        ? l.map((x) => ({
          id: x.id, cle: x.id, designation: x.designation, quantite: nombreEnSaisie(x.quantite), prix_unitaire_ht: nombreEnSaisie(x.prix_unitaire_ht),
          taux_tva: nombreEnSaisie(x.taux_tva), ...(MENTIONS_FIGEES_EXPORTEES ? provenanceDeLaLigneLue(x) : PROVENANCE_VIDE),
          // La remise d'un brouillon (RL3), en euros : le pourcentage n'a jamais été gardé (RL-Q1 (A)).
          remise: REMISES_DES_LIGNES_PREVUES ? saisieDeLaRemiseLue(x) : SAISIE_SANS_REMISE,
          ...(ACOMPTES_PREVUS && typeof (x as { reprise_facture_id?: unknown }).reprise_facture_id === 'string'
            ? { reprise_facture_id: (x as { reprise_facture_id?: unknown }).reprise_facture_id as string } : {}),
        }))
        : [ligneVide(statutTva, nouvelleCle())])
      if (ACOMPTES_PREVUS) {
        setLignesDAcompte(l.map((x) => ({
          designation: x.designation, quantite: x.quantite, prix_unitaire_ht: x.prix_unitaire_ht, taux_tva: x.taux_tva,
          unite: x.unite ?? null, reference: x.reference ?? null, article_id: x.article_id ?? null, nature: x.nature ?? null,
        })))
      }
      // L'article d'où vient chaque ligne, tel que le brouillon le garde (étape A7b).
      if (MENTIONS_FIGEES_EXPORTEES) {
        setProvenance(Object.fromEntries(l.filter((x) => x.article_id != null).map((x) => [x.id, x.article_id as string])))
      }
      setChargementLignes(false)
    })
    return () => { annule = true }
  }, [facture, statutTva])

  // Les articles : lus à l'ouverture, jamais avant que l'espace les ouvre (`ARTICLES_EXPORTES`). Une réponse arrivée après un
  // changement de dossier ne s'inscrit pas (`annule`).
  useEffect(() => {
    if (!ARTICLES_EXPORTES) return
    let annule = false
    dossierAffiche.current = dossierId
    lireLesArticles(dossierId).then(
      (lu) => { if (!annule) setLectureArticles({ cle: dossierId, lu }) },
      (e: unknown) => { if (!annule) setLectureArticles({ cle: dossierId, echec: e }) },
    )
    return () => { annule = true }
  }, [dossierId])

  // Ce que la validation fige : lu à l'ouverture (étape A7b). La lecture ne rejette jamais ; une réponse arrivée après un
  // changement de dossier ne s'inscrit pas.
  useEffect(() => {
    if (!MENTIONS_FIGEES_EXPORTEES) return
    let annule = false
    lireCeQueLaValidationFige(dossierId).then((lu) => { if (!annule) setLectureValidation({ cle: dossierId, lu }) })
    return () => { annule = true }
  }, [dossierId])

  // Les identités des fiches liées (LM3) : lues quand la liste lue en entier en porte une, gardées AVEC cette liste — une relecture
  // des contacts les relit, et une réponse tardive ne s'inscrit pas.
  const [lectureIdentites, setLectureIdentites] = useState<{ cle: readonly Contact[]; lu: LectureDesIdentites } | null>(null)
  const contactsLusEnEntier = lectureContacts?.cle === dossierId && 'lu' in lectureContacts && lectureContacts.lu.complete
    ? lectureContacts.lu.lignes : null
  useEffect(() => {
    if (!FICHES_LIEES_PREVUES || contactsLusEnEntier == null || !contactsLusEnEntier.some(estFicheLiee)) return
    let annule = false
    void lireLesIdentitesDesFichesLiees(dossierId).then((lu) => { if (!annule) setLectureIdentites({ cle: contactsLusEnEntier, lu }) })
    return () => { annule = true }
  }, [dossierId, contactsLusEnEntier])

  // Les contacts : lus à l'ouverture, jamais avant que l'espace les ouvre (`CONTACTS_EXPORTES`). Même garde que les articles.
  useEffect(() => {
    if (!CONTACTS_EXPORTES) return
    let annule = false
    dossierAffiche.current = dossierId
    lireLesContacts(dossierId).then(
      (lu) => { if (!annule) setLectureContacts({ cle: dossierId, lu }) },
      (e: unknown) => { if (!annule) setLectureContacts({ cle: dossierId, echec: e }) },
    )
    return () => { annule = true }
  }, [dossierId])

  function majLigne(index: number, patch: Partial<LigneEdit>) {
    setLignes((prev) => prev.map((l, i) => (i === index ? { ...l, ...patch } : l)))
  }
  function ajouterLigne() {
    const cle = nouvelleCle()
    setLignes((prev) => [...prev, ligneVide(statutTva, cle)])
  }
  function retirerLigne(index: number) {
    setLignes((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : prev))
  }

  // Un champ que la règle commune ne lit pas (lib/saisieDecimale.ts) retient les deux boutons, sous sa raison : il ne compte
  // ici que pour zéro, le temps de l'affichage, et la facture ne part pas avec lui.
  const refusDesChampsDesLignes = lignes.map((l, i) => refusDesSaisies([
    [`Ligne ${i + 1}, quantité`, l.quantite, QUANTITE_SIGNEE], [`Ligne ${i + 1}, prix unitaire HT`, l.prix_unitaire_ht, PRIX_SIGNE],
    [`Ligne ${i + 1}, taux de TVA`, l.taux_tva, TAUX_DE_TVA],
  ])).find((r) => r !== null) ?? null
  const lignesNumeriques = lignes.map((l) => ({
    cle: l.cle,
    designation: l.designation,
    quantite: nombreAffichable(l.quantite, QUANTITE_SIGNEE) ?? 0,
    prix_unitaire_ht: nombreAffichable(l.prix_unitaire_ht, PRIX_SIGNE) ?? 0,
    taux_tva: nombreAffichable(l.taux_tva, TAUX_DE_TVA) ?? 0,
    ...(acompte.etat === 'finale' && l.reprise_facture_id ? { reprise_facture_id: l.reprise_facture_id } : {}),
  }))
  // Une ligne sans désignation ou sans quantité positive ne part pas (lib/factures.ts:lignesSaisies). Les TOTAUX sont
  // donc ceux des lignes qui partent, et d'aucun autre jeu : la base stocke l'en-tête tel qu'il est envoyé, et un total
  // qui comptait une ligne écartée — une remise saisie en quantité négative, une ligne dont on a oublié la désignation —
  // faisait une facture dont l'en-tête contredit les lignes, à l'aperçu comme à la plateforme qui la reçoit.
  // Une ligne de reprise d'une finale (étape P5b5b) part toujours, à sa quantité −1 : elle est posée par la base.
  const estReprise = (l: { reprise_facture_id?: string }) => l.reprise_facture_id != null
  const saisies = lignesSaisies(lignesNumeriques.filter((l) => !estReprise(l)))
  const lignesValides = lignesNumeriques.filter((l) => estReprise(l) || saisies.valides.includes(l))
  const lignesEcartees = saisies.ecartees
  // LA REMISE D'UNE LIGNE (RL3 ; MANQ2-Q3 (A), docs/conceptions/68-remise-par-ligne.md) : offerte le drapeau levé, sur une facture
  // qui n'est ni un acompte ni une finale (RL-Q3 (A) : la chaîne d'un devis n'en porte pas encore ; tant qu'on ne sait pas, non
  // plus). Une facture tirée d'un devis SANS acompte est une « finale » pour `acompteDeLaFacture` (son lien de `devis_factures`
  // porte le rôle « finale ») : la colonne ne s'y offre pas non plus, et le formulaire dit pourquoi (RL5 bis). Chaque ligne qui part porte sa remise TELLE QU'ELLE PART — un pourcentage converti en montant sur son brut (RL-Q1 (A)),
  // un motif sans ses blancs de bord —, ou le refus de l'écran quand sa saisie ne fait pas un montant ; une reprise d'acompte n'en
  // porte jamais. Drapeau baissé : aucune, et les totaux d'hier, `calculerTotaux`.
  const remisesOffertes = REMISES_DES_LIGNES_PREVUES && acompte.etat === 'sans'
  // Chaque refus de remise nomme la ligne AFFICHÉE (relecture adverse du 12/12/2026) : une ligne vide qui ne part pas peut
  // précéder une ligne remisée, et le rang parmi les lignes qui partent disait « Ligne 1 » de la ligne affichée en 2.
  const numerosAffiches = lignesValides.map((l) => lignes.findIndex((x) => x.cle === l.cle) + 1)
  const remisesSaisies = lignesValides.map((l, i) => {
    const saisie = lignes.find((x) => x.cle === l.cle)?.remise ?? SAISIE_SANS_REMISE
    return remisesOffertes && !estReprise(l) ? remiseDeLaSaisie(saisie, l, false, numerosAffiches[i]) : { remise: SANS_REMISE }
  })
  const remisesQuiPartent: RemiseDeLaLigne[] = remisesSaisies.map((r) => ('remise' in r ? r.remise : SANS_REMISE))
  const totaux = remisesOffertes
    ? totauxRemises(lignesValides.map((l, i) => ({ ...l, ...remisesQuiPartent[i] })), false)
    : calculerTotaux(lignesValides)
  // Les lignes TELLES QU'ELLES PARTENT : les quatre champs d'hier et, depuis l'étape A7b, leur unité, leur référence (sans les
  // blancs de ses bords), leur nature et l'article d'où elles viennent — un champ vide part nul.
  // Celles d'un brouillon d'acompte, TELLES QUE LUES (étape P5b5b) ; une reprise d'une finale porte l'acompte qu'elle reprend.
  const lignesQuiPartent = acompte.etat === 'acompte' && lignesDAcompte ? lignesDAcompte : lignesValides.map((l, i) => {
    // La remise part avec la ligne, ses deux clés ou aucune (RL3) : drapeau baissé, la ligne d'hier, au caractère près.
    const ligne = {
      designation: l.designation, quantite: l.quantite, prix_unitaire_ht: l.prix_unitaire_ht, taux_tva: l.taux_tva,
      ...clesDeLaRemise(remisesQuiPartent[i]),
    }
    const reprise = l.reprise_facture_id ? { reprise_facture_id: l.reprise_facture_id } : {}
    if (!MENTIONS_FIGEES_EXPORTEES) return { ...ligne, ...reprise }
    return { ...ligne, ...provenanceQuiPart(lignes.find((x) => x.cle === l.cle) ?? PROVENANCE_VIDE, provenance[l.cle] ?? null), ...reprise }
  })
  // LA FACTURE DÉJÀ PAYÉE À SON ÉMISSION (MANQ2-Q1 (A) ; lib/factureDejaPayee.ts, préparée n° 44) : la case s'offre, le drapeau
  // levé, là seulement où la base l'accepte — une facture dont aucune ligne TELLE QU'ELLE PART ne reprend un acompte, une facture
  // d'acompte comprise ; sa clé part toujours, fausse quand elle ne s'offre pas (un brouillon qui la portait la perd, comme un champ
  // caché). Drapeau baissé : ni case ni clé, l'en-tête d'hier.
  const caseDejaPayee = FACTURE_DEJA_PAYEE_PREVUE && caseDejaPayeeOfferte('facture', lignesQuiPartent)
  const champDejaPayee: { deja_payee?: boolean } = FACTURE_DEJA_PAYEE_PREVUE ? champDeLaCaseDejaPayee(caseDejaPayee, dejaPayee) : {}
  // CE QUE LA VALIDATION D'UN ACOMPTE OU D'UNE FINALE REFUSERAIT (étape P5b5b ; P5B2-Q3) : les refus d'`enregistrer_facture`
  // remplacée, sur les lignes telles qu'elles partent, après ceux d'hier ; et la phrase qui nomme ce qui part.
  const refusDeLAcompte = acompte.etat === 'acompte' ? refusDeLaValidationDeLAcompte(acompte, lignesQuiPartent)
    : acompte.etat === 'finale' ? refusDeLaValidationDeLaFinale(acompte, lignesQuiPartent) : null
  const lignesFigees = acompte.etat === 'acompte'
  // CE QUE LA BASE REFUSERAIT DES REMISES (RL3 ; `enregistrer_facture` et la garde `garder_remises_des_lignes`, préparée n° 42),
  // au brouillon comme à la validation : d'abord une saisie qui ne fait pas un montant (les mots de l'écran), puis les refus de la
  // base dans son ordre et sous ses mots, sur les lignes TELLES QU'ELLES PARTENT, numérotées comme elle les nomme.
  // Chaque ligne affichée par son numéro À L'ÉCRAN ; le refus de chacune se dit contre elle (`refusDesRemisesParLigne`, rangé comme
  // `lignesValides`), et le premier — celui que la base opposerait — sous les lignes.
  const contexteDesRemises = { avoir: false, chaineDUnDevis: false, reprise: false }
  // Les mots de la base y écrivent leurs montants à sa manière (« 1234,50 € ») : à l'écran, au format de l'application.
  const refusDesRemisesParLigne: (string | null)[] = remisesSaisies.map((r, i) => (!remisesOffertes ? null
    : 'refus' in r ? r.refus : montantsOuRien(refusDeLaRemiseDeLaLigne(lignesQuiPartent[i], numerosAffiches[i], contexteDesRemises))))
  const refusDeLaRemise = remisesOffertes
    ? (remisesSaisies.map((r) => ('refus' in r ? r.refus : null)).find((r) => r != null)
      ?? montantsOuRien(refusDesRemisesNumerotees(lignesQuiPartent, contexteDesRemises, numerosAffiches)))
    : null

  // CE QUE LE STATUT DE TVA DU DOSSIER DIT DE CETTE FACTURE, avant le clic (lib/statutTva.ts).
  // Une ligne taxée sur un dossier qui ne facture pas de TVA la rend due du seul fait de l'avoir facturée (CGI,
  // art. 283, 3) : la validation se refuse — une facture validée ne se corrige que par un avoir. Le brouillon reste
  // enregistrable, pour le temps de changer le statut si c'est lui qui est en retard.
  const refusTaxe = lignesValides.map((l) => refusTauxPositif(statutTva, l.taux_tva)).find((r) => r != null) ?? null
  // La mention de TVA que la facture doit porter : celle du statut, ou — pour un redevable — celle de l'article de
  // son exonération dès qu'une ligne est à 0 %. Absente du texte (effacée, ou un brouillon d'avant), elle se propose.
  const ligneAZero = lignesValides.some((l) => l.taux_tva === 0)
  const mentionAttendue = horsTva ? null : statutTva === 'redevable'
    ? (ligneAZero ? exonerationDe(articleExoneration)?.mention ?? null : null)
    : mentionTva(statutTva, articleExoneration)
  const mentionAbsente = mentionAttendue != null && !mentionsLegales.includes(mentionAttendue) ? mentionAttendue : null
  // Un redevable sans article dont une ligne est à 0 % : on ne sait pas quelle exonération la justifie.
  const zeroSansArticle = !horsTva && statutTva === 'redevable' && ligneAZero && exonerationDe(articleExoneration) == null
  // La mention de la franchise sur un dossier qui n'y est pas : celle que l'application proposait à tout dossier non
  // assujetti, donc à un dossier de soins exonérés.
  const franchiseHorsStatut = statutTva !== 'franchise' && mentionsLegales.includes('293 B')
  const manqueMention = manqueMentionTva(statutTva, articleExoneration)
  // CE QUI RETIENT LA VALIDATION POUR LES MENTIONS (relecture du 31/10/2026) : la mention de TVA attendue qui manque, la
  // franchise citée hors de son statut (lib/statutTva.ts), une facture à une entreprise qui ne dirait aucun taux de pénalités
  // (lib/mentionsFigeesVue.ts). Dit avant le clic ; le brouillon reste enregistrable.
  // La date de règlement d'une facture à une entreprise (C. com., art. L441-9 ; lib/echeanceDeLaFacture.ts, FAC-061) : jugée
  // sur la date TELLE QU'ELLE PART ; au-delà de soixante jours, un avis seul (art. L441-10, I ; FAC-127).
  const echeanceAJuger = { type: 'facture' as const, typeClient: mentions.typeClient, dateEmission, dateEcheance }
  // L'échéance qui manque se dit UNE fois, par le refus qui tient le bouton de validation : l'aperçu de transmission, plus bas,
  // ne redit pas le refus des fonctions qui transmettent (`echeanceDejaDite`), il y renvoie d'une ligne.
  const echeanceRefusee = refusSansEcheance(echeanceAJuger) !== null
  const refusConformite = refusDeLaMentionTva(mentionAbsente, franchiseHorsStatut)
    ?? refusSansPenalites(lectureDesParametres, dossierId, mentions.typeClient, mentionsLegales)
    ?? refusSansEcheance(echeanceAJuger)
  const avisDuDelai = avisDuDelaiDePaiement(echeanceAJuger)
  // L'échéance antérieure à l'émission (FACT-ECH2-Q1 (A)) : un avis, jamais un refus.
  const avisDeLEcheance = avisDeLEcheanceAnterieure(echeanceAJuger)
  // LE MANDAT DE FACTURATION (lib/mandatDeFacturation.ts, OEC-033 et FAC-091), au cabinet seul : aucune lettre de mission en
  // vigueur à la date d'émission ne porte la mission qui facture au nom du client. Un avis sous la date et un paragraphe de la
  // confirmation ; jamais un refus.
  const avisDuMandat = props.espace === 'cabinet'
    ? avisDuMandatDeFacturation({ mandataire: props.mandataire, missions: props.missionsDuDossier, dossierId, dateEmission, piece: 'facture' })
    : null
  // La facture s'émet dès la réalisation de l'opération (CGI, art. 289, I-3 ; C. com., art. L441-9 ; lib/delaiDeFacturation.ts,
  // FAC-007) : un avis sous la date de l'opération, jamais un refus. Muet sur une facture d'acompte, ou tant qu'on ne sait pas
  // si le brouillon en est une.
  const avisDeLaDateDeFacture = avisDeLaFactureTardive({
    type: 'facture', acompteOuInconnu: acompte.etat === 'acompte' || acompte.etat === 'retenu', prestation: mentions.prestation,
    datePrestation: mentions.datePrestation, periodeDebut: mentions.periodeDebut, periodeFin: mentions.periodeFin, dateEmission,
  })
  // Une date d'émission passée de plus d'une semaine, ou d'une année antérieure (FACT-ANTIDATE-Q1 (B) ; CGI, ann. II,
  // art. 242 nonies A, I ; lib/dateDEmissionPassee.ts) : un avis sous la date, jamais un refus, contre le jour de Paris.
  const avisDeLaDatePassee = avisDeLaDateDEmissionPassee({ type: 'facture', dateEmission, aujourdhui: jourDeParis })
  // La note due à un particulier pour une prestation de services de 25 € TTC ou plus (arrêté n° 83-50/A du 3 octobre 1983 ;
  // lib/noteAuParticulier.ts, FAC-096 à FAC-100) : un avis, jamais un refus, sur le TTC des lignes telles qu'elles partent.
  // L'arrêté vise le PRIX DE LA PRESTATION (art. 1) : sur une finale, le TTC des lignes hors reprise de l'acompte, jamais le net à
  // payer — une prestation de 120 € qui reprend 100 € se taisait (nl-15#2). Une finale ne porte pas de remise (`remisesOffertes`).
  const avisDeLaNote = avisDeLaNoteAuParticulier({
    type: 'facture', acompteOuInconnu: acompte.etat === 'acompte' || acompte.etat === 'retenu',
    typeClient: mentions.typeClient, nature: mentions.nature,
    montantTtc: acompte.etat === 'finale' ? calculerTotaux(lignesValides.filter((l) => !estReprise(l))).montant_ttc : totaux.montant_ttc,
  })
  // La réduction de prix nommée comme telle, au taux de l'opération qu'elle diminue (CGI, ann. II, art. 242 nonies A, I-9° ;
  // C. com., art. L441-9 ; CGI, art. 267, II-1° ; lib/remisesDeLaFacture.ts, FAC-037 et FAC-060) : un avis sous les lignes,
  // jamais un refus, sur les lignes telles qu'elles partent ; la reprise d'un acompte, posée par la base, n'y entre pas.
  const avisDesReductions = avisDesRemises({ type: 'facture', lignes: lignesQuiPartent })
  // CE QUE LA GARDE DES FACTURES REFUSE AU SEUL ACCÈS « VENTES » (FACTURE-Q1 et FACTURE-Q2, réponses du cabinet du 02/11/2026 ;
  // lib/validationDeLaFacture.ts) : une facture d'un dossier au statut de TVA à préciser, ou exonéré sans article. Dans
  // l'espace du client, la validation se retient avant le clic, sous les mots de la base ; au cabinet, qui la valide encore,
  // l'avis le dit. Le brouillon reste enregistrable. Le statut et l'article sont ceux du dossier, que la facture figera.
  const statutAJuger = { type: 'facture' as const, statutTva, articleExoneration, cabinet: espace === 'cabinet' }
  const refusDuStatut = refusDuStatutDeTva(statutAJuger)
  const avisDuStatut = avisDuStatutDeTva(statutAJuger)
  // LA DATE D'ÉMISSION (rangs 17 et 18 de la même garde) : à venir après le jour de Paris, ou antérieure à la plus récente
  // de la série où la base la numérotera — celle de QUI valide (A9a : le cabinet, son mandataire ; le client, la sienne), au
  // modèle en vigueur, ses factures validées et reprises (lib/validationDeLaFacture.ts). L'espace client ne lit pas les
  // modèles : le rang 18 s'y tait, et la base le juge au clic. Jugée sur la date TELLE QU'ELLE PART, pour tout auteur, et dite avant le clic ;
  // le brouillon reste enregistrable (la date ne se juge qu'à la validation). Sur une liste lue en partie, le rang 18 se tait —
  // une facture plus récente peut manquer, et la base le dira au clic — mais le rang 17 ne dépend d'aucune liste : on le dit encore.
  // Le jour de Paris se lit ici, à chaque rendu, jamais au chargement du module, et se relit quand l'onglet revient ou que
  // minuit passe (`useJourDeParis`) : un refus « à venir » jugé contre la veille tomberait faux.
  const refusDeLaDate = refusDeLaDateDEmission({
    type: 'facture', dateEmission, aujourdhui: jourDeParis, factures: facturesDeLaSerie ?? [],
    // Le dossier du cabinet (LM2) numérote dans la série du dossier, même quand le cabinet valide (`serieDeQuiValide`).
    espace: serieDeQuiValide(espace, props.espace === 'cabinet' ? props.mandataire : null), modeles: modelesDeNumerotation,
  // LA CHRONOLOGIE DU DOSSIER (FACT2-Q4, lib/signeEtChronologieALaValidation.ts), après eux comme dans la base : dans l'espace
  // du client, une date d'avant la plus récente facture validée du dossier, toutes séries confondues — l'AUTEUR, jamais la
  // série (le dossier du cabinet n'y entre pas). Muette sur une liste non lue, et tant que sa migration n'est pas en base.
  }) ?? chronologieDuDossierAvantLeClic({ espace, dateEmission, factures: facturesDeLaSerie })
  // LA DATE VIDÉE (relecture adverse du 12/12/2026 ; lib/validationDeLaFacture.ts) : le sélecteur d'un téléphone s'efface d'un
  // geste, et « Valider la facture » passe outre `required` — la base daterait la facture du jour de son serveur. Une règle
  // d'écran, avant les refus de la date ; le brouillon reste sous `required`.
  const refusSansDate = refusSansDateDEmission(dateEmission)

  function ajouterMention(mention: string) {
    // Sur ce que le champ montre : la saisie, ou la mention proposée.
    setMentionsLegales(mentionsLegales.trim() ? `${mention}\n${mentionsLegales}` : mention)
  }

  // LES MENTIONS DE LA FACTURE ÉLECTRONIQUE (ligne 28.5, étape c4 ; lib/mentionsFacture.ts).
  function majMentions(patch: Partial<SaisieMentions>) {
    setMentions((m) => ({ ...m, ...patch }))
  }
  // Le SIREN qu'un SIRET porte s'applique sans attendre un clic, tant qu'on n'en a pas saisi un autre.
  function changerSiret(valeur: string) {
    const siren = sirenDuSiret(valeur)
    if (siren && (mentions.siren.trim() === '' || mentions.siren === sirenDuSiret(tiersSiret))) majMentions({ siren })
    setTiersSiret(valeur)
  }

  // L'ÉMETTEUR DANS « MES VENTES » (étape A7b, A7-Q2) : le SIRET et l'adresse du DOSSIER, que le cabinet renseigne, montrés et
  // plus saisis — la validation par le client les compare à ceux du dossier, et un brouillon reprend l'adresse du dossier.
  const adresseDuDossierSeule = MENTIONS_FIGEES_EXPORTEES && espace === 'client'
  // L'en-tête tel qu'il s'enregistre, et tel que l'aperçu de la transmission le juge : un seul assemblage pour les deux.
  const entete = {
    tiers_nom: tiersNom.trim(),
    tiers_adresse: tiersAdresse.trim() || null,
    tiers_siret: siretAEnregistrer(tiersSiret),
    date_emission: dateEmission,
    date_echeance: dateEcheance || null,
    notes: notes.trim() || null,
    mentions_legales: mentionsLegales.trim() || null,
    emetteur_nom: dossierNom || null,
    emetteur_siret: dossierSiret || null,
    emetteur_adresse: adresseDuDossierSeule ? dossierAdresse?.trim() || null : emetteurAdresse.trim() || null,
    // Ceux d'un brouillon d'acompte, tels que la base les a posés (étape P5b5b) : ils ne se retouchent pas.
    montant_ht: acompte.etat === 'acompte' && facture ? facture.montant_ht : totaux.montant_ht,
    montant_tva: acompte.etat === 'acompte' && facture ? facture.montant_tva : totaux.montant_tva,
    montant_ttc: acompte.etat === 'acompte' && facture ? facture.montant_ttc : totaux.montant_ttc,
    ...mentionsAEnregistrer(mentions, 'facture'),
    // Le contact d'où vient le client (étape A7b) : la clé part toujours, nulle sans contact — un brouillon rouvert garde le sien.
    ...(MENTIONS_FIGEES_EXPORTEES ? { contact_id: contactChoisi } : {}),
    // Les trois colonnes d'e7a : aucune clé drapeau baissé, les trois toujours levé (un champ caché repart à nul).
    ...champsInternationaux(qp),
    // La case « déjà payée » (MANQ2-Q1 (A)) : aucune clé drapeau baissé, toujours levé.
    ...champDejaPayee,
  }
  // L'ADRESSE DU CLIENT (JJ-Q4 ; le rang 19, le déclencheur qui suit la garde des factures ; lib/validationDeLaFacture.ts) :
  // une facture à une entreprise ou à un organisme public, sans l'adresse de son client, jugée sur l'en-tête TEL QU'IL PART,
  // pour tout auteur ; le brouillon reste enregistrable. Sous `ADRESSE_DU_CLIENT_EXIGEE`, levé avec la migration.
  const refusDeLAdresse = ADRESSE_DU_CLIENT_EXIGEE
    ? refusDeLAdresseDuClient({ type: 'facture', typeClient: entete.type_client, tiersAdresse: entete.tiers_adresse })
    : null
  // LA LIGNE À 0 % D'UN REDEVABLE SANS ARTICLE (A7C-Q1 ; le rang 20, le même déclencheur, sous le même drapeau) : le statut
  // et l'article du dossier, que la validation figera, et les lignes telles qu'elles partent, et le régime d'e7a tel qu'il part
  // (nul drapeau d'e7b baissé). Levé, le drapeau remplace l'alerte d'hier (`zeroSansArticle`) par le refus.
  const refusDeLaLigne = ADRESSE_DU_CLIENT_EXIGEE
    ? refusDeLaLigneAZero({
      type: 'facture', statutTva, articleExoneration, regimeInternational: qp.regime, tauxDesLignes: lignesValides.map((l) => l.taux_tva),
    })
    : null
  // UNE FACTURE AU TOTAL NÉGATIF (FACT2-Q3 (A)) : un avoir qui ne dit pas son nom, jugé sur le TTC TEL QU'IL PART ; la
  // validation se retient avant le clic, le brouillon reste enregistrable (le temps de corriger une ligne).
  const refusDuTotal = refusDuTotalNegatif({ type: 'facture', montantTtc: entete.montant_ttc })
  // Ce que la base refuserait des mentions : ni le brouillon ni la validation ne partent, et l'écran dit pourquoi.
  const refusMentions = refusDesMentions(mentions, tiersSiret, 'facture')
  // L'option pour les débits ne vise que des prestations de services (CGI, ann. II, art. 242 nonies A, I, 11° bis).
  const optionDebits = statutTva === 'redevable' && tvaSurDebits
  const debitsImprimes = optionDebits && (mentions.nature === 'services' || mentions.nature === 'mixte')
  // UNE FACTURE VALIDÉE NE SE CORRIGE PLUS QUE PAR UN AVOIR : ce qui l'empêcherait de partir par une plateforme agréée se
  // dit AVANT la validation, avec le jugement même des fonctions qui la transmettent. Pas tant que la base refuserait la
  // saisie : il y a d'abord cela à corriger, et le redire ici le dirait deux fois.
  const apercu: ApercuTransmission | null = refusMentions.length > 0 ? null : apercuDeTransmission({
    facture: { type: 'facture', ...entete },
    // Les lignes avec leur remise TELLE QU'ELLE PART (facture-form#1, relecture du 26/12/2026) : jugées sans elle contre un
    // en-tête net de remise, elles disaient la facture « ne se retrouve pas dans ses lignes ».
    lignes: lignesValides.map((l, i) => ({ ...l, ...clesDeLaRemise(remisesQuiPartent[i]) })),
    statutTva,
    articleExoneration,
    numeroTvaAttribue,
    optionDebits,
    // Le jour de PARIS, celui que les fonctions qui transmettent jugent (superpdp-emit, plateforme-agreee) et que la date
    // proposée suit : le jour local d'un navigateur en retard sur Paris dirait « pas encore arrivé » la facture du jour.
    aujourdHui: jourDeParis,
    echeanceDejaDite: echeanceRefusee,
  })
  const nonTransmissible = apercu?.cas === 'a_completer' && versEntreprise(mentions.typeClient) ? apercu : null
  // LA FACTURE D'UN DOSSIER BASCULÉ (chantier EC-Q3, étape VF8c ; lib/sourceDeLaVente.ts) : ce que la validation d'une facture
  // SOURCE refuserait de plus — la nature absente, la facture mixte, la frontière d'un exercice validé (au cabinet seul : le
  // client ne la lit pas, la base la juge) —, jugé par le module sur l'en-tête TEL QU'IL PART, et la phrase qui confirme la
  // validation. Le brouillon n'est jamais retenu : la source ne se fixe qu'à la validation. Un dossier qui n'a pas basculé n'y
  // trouve rien.
  const jugementSource = jugementDeLaValidation(
    espace, { type: 'facture', nature_operation: entete.nature_operation, date_emission: entete.date_emission }, reglageDesVentes, null,
  )

  // Verrou en `useRef`, et POSÉ AVANT LE `try` : `saving` est un état React, donc `disabled={!!saving}`
  // ne prend effet qu'au rendu SUIVANT et laisse passer deux envois rapprochés (CLAUDE.md). Dans le
  // `try`, le `return` du deuxième sortirait par le `finally`, qui relâcherait le verrou du PREMIER,
  // encore en cours — il faut trois envois pour le voir, et deux suffisent à croire la version
  // fautive correcte.
  //
  // Le doublon ne coûte pas une ligne de trop. Sur une facture NEUVE, `p_facture_id` vaut `null` aux
  // deux appels : `enregistrer_facture` prend sa branche INSERT deux fois, et chacune consomme son
  // propre numéro de la suite annuelle. Ce sont DEUX factures validées, identiques, immuables — la
  // suppression n'est offerte que sur un brouillon, et la seule sortie légale est un avoir.
  // Sur un brouillon existant, la base rattrape (le `select … for update` sérialise, et le second
  // appel se fait refuser) ; c'est la création qui n'a aucun filet.
  //
  // ET LE FORMULAIRE EST LE PIRE DÉCLENCHEUR : « Enregistrer le brouillon » est un `type="submit"`,
  // donc deux « Entrée » rapprochés suffisent, geste plus banal que deux clics.
  const enregistrementEnCours = useRef(false)
  // UNE RÉPONSE PERDUE SUR UNE FACTURE NEUVE (relecture adverse du 12/12/2026, lib/venteCoupee.ts) : la base l'a peut-être créée
  // — validée, sous un numéro qui ne se retire plus. La liste se relit, et les deux gestes restent retenus tant que la fenêtre est
  // ouverte : un second envoi, `p_facture_id` encore nul, en créerait une seconde. Un brouillon existant reste offert (la base
  // sérialise sur sa ligne, et refuse de réécrire une facture validée).
  const [peutEtreCreee, setPeutEtreCreee] = useState(false)

  // ── UN ARTICLE DANS LA FACTURE (espace client, étape A2b ; lib/articlesFacture.ts, conception : HISTORIQUE.md, §A.1) ──────────
  // « Choisir un article » remplit la ligne (la désignation, la quantité 1, le prix et le taux du statut de TVA du jour) ; la
  // ligne reste LIBRE, et la changer n'écrit jamais rien dans l'article. Deux gestes à part, jamais faits en passant : « Mettre
  // l'article à ce prix » et « Enregistrer comme article », par `enregistrer_article` seule. Rien n'est offert avant la lecture
  // des articles, ni sur une lecture partielle ou refusée (l'unicité d'une référence ne se juge pas sur une liste tronquée).
  //
  // LA MENTION DE TVA : le formulaire la propose déjà (`mentionAbsente`, « Ajouter la mention », d'après le statut et les taux
  // des lignes — la même que `mention` de `choixDArticle`, confrontée par FactureFormModalArticles.test.tsx) ; le choix n'en ajoute
  // pas une seconde.
  const courante = lectureArticles?.cle === dossierId ? lectureArticles : null
  const articlesLus = courante != null && 'lu' in courante ? courante.lu : null
  const articlesEntiers: readonly Article[] | null = articlesLus?.complete ? articlesLus.lignes : null
  const articlesEnCours = articlesEntiers?.filter((a) => a.retire_le == null) ?? []

  const [fenetreArticle, setFenetreArticle] = useState<FenetreArticle | null>(null)
  // FEN2-Q1 (A) : la confirmation d'un remplacement s'ouvre depuis la fenêtre de choix, qui se ferme avant elle ; à sa fermeture,
  // le focus revient au bouton qui a ouvert le choix — « Choisir un article » de la ligne, « Choisir un client » —, jamais au document.
  const boutonsDeChoixDArticle = useRef<Record<string, HTMLButtonElement | null>>({})
  const boutonDeChoixDuClient = useRef<HTMLButtonElement | null>(null)
  useFocusRenduALaFermeture(fenetreArticle?.genre === 'remplacer' ? fenetreArticle.cle : null, (cle) => boutonsDeChoixDArticle.current[cle] ?? null)
  useFocusRenduALaFermeture(fenetreContact?.genre === 'remplacer' ? 'client' : null, () => boutonDeChoixDuClient.current)
  const [articleOccupe, setArticleOccupe] = useState(false)
  const [erreurArticle, setErreurArticle] = useState<string | null>(null)
  const [messageArticle, setMessageArticle] = useState<string | null>(null)

  // Le verrou des gestes d'article, en `useRef` et POSÉ AVANT LE `try` : relâché dans le `finally`, APRÈS la relecture des
  // articles (un second clic pendant qu'elle court écrirait sur ce que la liste montrait avant), relue aussi sur un refus. Il
  // s'efface devant l'enregistrement de la facture, et l'enregistrement devant lui : aucun geste d'article pendant l'un, ni
  // l'inverse.
  const gesteArticleEnCours = useRef(false)
  // Celui du client (enregistrer le client de la facture comme contact) : le même, à lui, exclusif des deux autres dans les deux sens.
  const gesteContactEnCours = useRef(false)

  // Rend ce qu'elle a lu (nul sur un échec, ou quand une lecture plus récente l'a devancée) : une création coupée se juge dessus.
  async function relireArticles(): Promise<LectureDesArticles | null> {
    const courante = commencerRelireArticles()
    try {
      const lu = await lireLesArticles(dossierId)
      if (!courante()) return null
      if (dossierAffiche.current === dossierId) setLectureArticles({ cle: dossierId, lu })
      return lu
    } catch (e) {
      if (!courante()) return null
      if (dossierAffiche.current === dossierId) {
        setLectureArticles({ cle: dossierId, echec: e })
      }
      return null
    }
  }

  // `surCoupure` : un geste dont la réponse s'est perdue (connexion coupée) se juge sur la liste que la relecture rend, AVANT que le
  // verrou ne tombe — la base a peut-être écrit, et un second clic sur la même saisie créerait un second article (articles#1,
  // relecture adverse du 01/01/2027 ; le motif d'ArticlesVue, `lib/creationCoupee.ts`).
  async function sousVerrou<T>(
    repli: string, ecrire: () => Promise<T>, message: (ecrit: T) => string,
    surCoupure?: (relue: LectureDesArticles | null) => void,
  ): Promise<T | null> {
    if (gesteArticleEnCours.current || gesteContactEnCours.current || enregistrementEnCours.current) return null
    gesteArticleEnCours.current = true
    setArticleOccupe(true)
    setErreurArticle(null)
    setMessageArticle(null)
    let resultat: T | null = null
    let coupe = false
    try {
      const ecrit = await ecrire()
      setMessageArticle(message(ecrit))
      resultat = ecrit
    } catch (e) {
      coupe = estUneCoupureDuReseau(e)
      setErreurArticle(coupe ? pourLEspace(espace, refusDUnGesteDesVentes(e, repli)) : messageErreur(e, repli))
    } finally {
      const relue = await relireArticles()
      if (coupe && surCoupure) surCoupure(relue)
      gesteArticleEnCours.current = false
      setArticleOccupe(false)
    }
    return resultat
  }

  // Aucun geste pendant l'enregistrement de la facture, ni pendant un geste d'article ou de client (le temps de sa relecture compris).
  const gesteBloque = articleOccupe || contactOccupe || !!saving

  function ouvrirFenetre(fenetre: FenetreArticle) {
    setErreurArticle(null)
    setMessageArticle(null)
    setFenetreArticle(fenetre)
  }

  function appliquerChoix(cle: string, article: Article) {
    const { ligne } = choixDArticle(article, statutTva, articleExoneration)
    // Depuis l'étape A7b, l'article apporte aussi son unité, sa référence et sa nature, modifiables ensuite.
    const apporte = MENTIONS_FIGEES_EXPORTEES ? provenanceDeLArticle(article) : {}
    setLignes((prev) => prev.map((l) => (l.cle === cle ? { ...l, ...ligne, ...apporte } : l)))
    // Remplie par cet article, la ligne n'a plus la provenance qu'elle avait.
    setProvenance((p) => avecProvenance(p, cle, article.id))
  }

  // Une ligne déjà saisie ne se remplace qu'après une confirmation qui nomme ce qui sera remplacé (A2B-Q1).
  function choisir(cle: string, article: Article) {
    const ligne = lignes.find((l) => l.cle === cle)
    if (!ligne) { setFenetreArticle(null); return }
    const remplace = ceQueLeChoixRemplace(ligne, choixDArticle(article, statutTva, articleExoneration).ligne)
    if (remplace.length > 0) { setFenetreArticle({ genre: 'remplacer', cle, article, remplace }); return }
    appliquerChoix(cle, article)
    setFenetreArticle(null)
  }

  // « Mettre l'article à ce prix » d'une ligne : l'article de sa provenance TEL QUE LA LISTE LUE LE PORTE, et ce que le geste
  // enverrait (tous ses champs, le prix de la ligne seul changé) avec le refus que la base opposerait, dit avant le clic.
  function prixDeLaLigne(cle: string) {
    const ligne = lignes.find((l) => l.cle === cle)
    const idArticle = provenance[cle]
    if (!ligne || idArticle == null || articlesEntiers == null) return null
    const article = articlesEntiers.find((a) => a.id === idArticle) ?? null
    return { ligne, article, geste: gestePrixDeLArticle(dossierId, article, ligne.prix_unitaire_ht, articlesEntiers) }
  }

  async function mettreAuPrix(cle: string) {
    const lu = prixDeLaLigne(cle)
    // Seconde ceinture : le bouton est déjà grisé sous ce refus.
    if (lu == null || lu.geste.etat !== 'offert') return
    if (lu.geste.refus != null || lu.article == null) {
      setErreurArticle(lu.geste.refus)
      return
    }
    const { id } = lu.article
    const { saisie } = lu.geste
    // VERSART-Q1 (derrière `VERSION_LUE_DES_FICHES_PREVUE`) : l'article entier part, rempli de sa lecture ; la version lue le garde
    // d'effacer un changement venu depuis. Refusé, le catalogue est relu, et le geste suivant part de l'article du jour.
    const article = lu.article
    const ecrit = await sousVerrou(
      'Le prix de l’article n’a pas pu être mis à jour.',
      () => enregistrerArticle(dossierId, id, avecLaVersionLue(saisieEnvoyee(saisie), article, VERSION_LUE_DES_FICHES_PREVUE)),
      (a) => `Article « ${nomDansUnRefus(a.designation)} » : prix mis à jour.`,
    )
    if (ecrit) setFenetreArticle(null)
  }

  async function enregistrerCommeArticle(cle: string, saisie: SaisieArticle) {
    if (articlesEntiers == null) return
    // Seconde ceinture : le bouton est déjà grisé sous ce refus.
    const refus = refusDeLaSaisie(dossierId, { nouveau: true }, saisie, articlesEntiers)
    if (refus) {
      setErreurArticle(refus.message)
      return
    }
    // Un article NEUF ne se refait pas à l'aveugle : ce qui le désigne, tel que la base le range (sans blancs aux bords), et les
    // articles lus avant le geste. Coupée, la relecture tranche : faite, la ligne prend l'article relu et la fenêtre se ferme ;
    // absente, elle reste et la saisie se refait ; non tranchée, elle se ferme sur la phrase « peut-être enregistré », dite hors d'elle.
    const envoyee = saisieEnvoyee(saisie)
    const designation = envoyee.designation.trim()
    const reference = envoyee.reference === null ? null : envoyee.reference.trim()
    const avant = new Set(articlesEntiers.map((a) => a.id))
    const reconnue = (a: Article) => a.designation.trim() === designation && (a.reference === null ? null : a.reference.trim()) === reference
    const ecrit = await sousVerrou(
      'L’article n’a pas pu être enregistré.',
      () => enregistrerArticle(dossierId, null, envoyee),
      (a) => `Article « ${nomDansUnRefus(a.designation)} » enregistré.`,
      (relue) => {
        const issue = issueDUneCreationCoupee(avant, relue, 1, reconnue)
        const phrase = phraseDeLaCreationCoupee(issue, 'article', espace)
        if (issue === 'faite') {
          const trouve = relue?.lignes.find((a) => !avant.has(a.id) && reconnue(a)) ?? null
          if (trouve) setProvenance((p) => avecProvenance(p, cle, trouve.id))
          setErreurArticle(null)
          setMessageArticle(phrase)
          setFenetreArticle(null)
        } else if (issue === 'absente') setErreurArticle(phrase)
        else setFenetreArticle(null)
      },
    )
    if (ecrit) {
      // La ligne prend le nouvel article pour provenance : elle est désormais celle d'un article du catalogue.
      setProvenance((p) => avecProvenance(p, cle, ecrit.id))
      setFenetreArticle(null)
    }
  }

  // Ce que la ligne `i` offre : l'article de sa provenance, ses trois gestes, l'avertissement du choix.
  function articleDeLaLigne(l: LigneEdit, i: number) {
    if (!ARTICLES_EXPORTES || articlesEntiers == null) return null
    const lu = prixDeLaLigne(l.cle)
    const sansProvenanceConnue = provenance[l.cle] == null
    // L'avertissement du choix se dit tant que la ligne porte le taux que l'article lui a donné : un taux retouché à la main
    // n'est plus celui dont il parle.
    const apporte = lu?.article ? choixDArticle(lu.article, statutTva, articleExoneration) : null
    const avertissement = apporte?.avertissement != null && Number(l.taux_tva) === Number(apporte.ligne.taux_tva) ? apporte.avertissement : null
    return (
      <>
        {lu?.article && (
          <span className="muted" style={{ fontSize: '0.78rem' }}>
            Article : {lu.article.reference ? `${lu.article.reference} — ` : ''}{nomDansUnRefus(lu.article.designation)}
          </span>
        )}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {articlesEnCours.length > 0 && (
            <button
              type="button" className="btn btn-outline btn-sm" disabled={gesteBloque}
              aria-label={`Choisir un article, ligne ${i + 1}`} onClick={() => ouvrirFenetre({ genre: 'choix', cle: l.cle })}
              ref={(el) => { boutonsDeChoixDArticle.current[l.cle] = el }}
            >
              Choisir un article
            </button>
          )}
          {lu?.geste.etat === 'offert' && (
            <button
              type="button" className="btn btn-outline btn-sm" disabled={gesteBloque || lu.geste.refus != null} title={lu.geste.refus ?? undefined}
              aria-label={`Mettre l’article à ce prix, ligne ${i + 1}`} onClick={() => ouvrirFenetre({ genre: 'prix', cle: l.cle })}
            >
              Mettre l’article à ce prix
            </button>
          )}
          {sansProvenanceConnue && peutEnregistrerCommeArticle(l) && (
            <button
              type="button" className="btn btn-outline btn-sm" disabled={gesteBloque}
              aria-label={`Enregistrer comme article, ligne ${i + 1}`}
              onClick={() => ouvrirFenetre({ genre: 'saisie', cle: l.cle, depart: saisieDeLaLigne(l, statutTva) })}
            >
              Enregistrer comme article
            </button>
          )}
        </div>
        {/* Le refus du geste se lit aussi sous la ligne : une infobulle ne se voit pas au doigt. */}
        {lu?.geste.etat === 'offert' && lu.geste.refus != null && (
          <span className="muted" style={{ fontSize: '0.78rem' }}>{lu.geste.refus}</span>
        )}
        {avertissement && <span className="alerte-tva" style={{ fontSize: '0.8rem' }}>{pourLEspace(espace, avertissement)}</span>}
      </>
    )
  }

  // ── UN CLIENT DANS LA FACTURE (espace client, étape A4b2 ; lib/contactsFacture.ts, conception : HISTORIQUE.md, §A.4) ─────────────
  // « Choisir un client » remplit le client ENTIER (le nom, l'adresse, le SIRET, le type, le SIREN, l'adresse de facturation
  // électronique, le code service : un champ que le contact n'a pas est vidé) et propose l'échéance — la date d'émission plus son délai,
  // calculée AU CHOIX, que la date d'émission changée ensuite DIT sans la recalculer. La facture garde sa COPIE du client : la changer
  // ne change jamais le contact, et rien ne s'écrit au choix. « Enregistrer ce client », sur un client saisi à la main, est un geste
  // à part, par `enregistrer_contact` seule. Rien n'est offert avant la lecture des contacts, ni sur une lecture partielle ou refusée
  // (l'unicité d'un SIRET ne se juge pas sur une liste tronquée).
  //
  // LA RÈGLE DES SOINS se DIT ici et ne REFUSE rien : la facture reste enregistrable et validable ; seul « Enregistrer ce client » est
  // refusé, avant le clic, sous les mots de la base.
  const contactsCourants = lectureContacts?.cle === dossierId ? lectureContacts : null
  const contactsLus = contactsCourants != null && 'lu' in contactsCourants ? contactsCourants.lu : null
  const contactsEntiers: readonly Contact[] | null = contactsLus?.complete ? contactsLus.lignes : null
  const nombreDeContactsEnCours = contactsEntiers == null ? 0 : contactsEnCours(contactsEntiers).length
  const clientSaisi = clientEnSaisie({ tiersNom, tiersAdresse, tiersSiret }, mentions)
  const contactDeLaSaisie = contactDeLaProvenance(contactChoisi, contactsEntiers)
  // LM3 (`FICHES_LIEES_PREVUES`) : les fiches liées aux dossiers des clients, dans le dossier du cabinet. Leur identité se lit
  // de leur dossier (`identites_des_fiches_liees`) quand la liste en porte une, et jamais d'une copie ; sans lecture entière,
  // aucune ne se propose. Drapeau baissé, ou aucune fiche liée : rien ne se lit, le choix d'hier.
  const portedesFichesLiees = FICHES_LIEES_PREVUES && contactsEntiers != null && contactsEntiers.some(estFicheLiee)
  const identitesCourantes = portedesFichesLiees && lectureIdentites != null && lectureIdentites.cle === contactsEntiers
    ? lectureIdentites.lu : null
  const fichesAChoisir = contactsEntiers != null && identitesCourantes?.etat === 'lue'
    ? fichesLieesAChoisir(contactsEntiers, identitesCourantes.identites, dateEmission)
    : { offertes: [] as FicheLieeAChoisir[], parties: 0, illisibles: 0 }
  // La fiche liée d'où vient le client saisi : nommée par son identité LUE, jamais par la fiche (qui n'a pas de nom).
  const ficheDeLaSaisie = contactChoisi == null ? null : fichesAChoisir.offertes.find((f) => f.fiche.id === contactChoisi) ?? null
  const refusDesSoins = CONTACTS_EXPORTES ? refusDesSoinsDuClient(articleExoneration, clientSaisi) : null
  const echeanceDuContact = echeanceARecalculer(suiviEcheance, dateEmission, dateEcheance)

  // ── LA FACTURE FIGE SES MENTIONS (étape A7b ; lib/mentionsFigeesVue.ts) ─────────────────────────────────────────────────────
  // Les refus neufs d'`enregistrer_facture`, jugés sur la saisie TELLE QU'ELLE PART, après ceux d'hier et avant ceux de la source
  // de la vente : la provenance, puis un IBAN dans un texte (brouillon compris) ; à la validation, ceux de la validation figée.
  // La validation n'est offerte que sur ce qu'elle lit — le dossier, ses paramètres, ses clients et ses articles — lu EN ENTIER,
  // et sa confirmation NOMME ce que la facture figera et imprimera. Drapeau baissé, rien de cela.
  const lectureCourante = lectureValidation?.cle === dossierId ? lectureValidation.lu : null
  const jugementMentions = MENTIONS_FIGEES_EXPORTEES
    ? jugementDesMentions({
      espace, dossierId, facture: { type: 'facture', ...entete }, lignes: lignesQuiPartent, brouillon: facture, origine: null,
      listes: { contacts: contactsEntiers, articles: articlesEntiers }, lecture: lectureCourante,
      mandataire: props.espace === 'cabinet' ? props.mandataire : null,
    })
    : null
  const refusFigeBrouillon = jugementMentions?.refusDeLEnregistrement ?? null
  const refusFigeValidation = refusFigeBrouillon ?? jugementMentions?.retenue ?? jugementMentions?.refusDeLaValidation ?? null
  // CE QUE LA GARDE REFUSERAIT DU CLIENT ÉTABLI HORS DE FRANCE (étape e7b) : la forme, pour tout enregistrement ; puis le bloc
  // E7A et la mention du dossier, pour la validation — sur la saisie TELLE QU'ELLE PART, aux mots de
  // lib/factureInternationale.ts. Le numéro du vendeur est celui que la validation figera, lu du jugement des mentions.
  const jugementInter = jugementInternational({
    qp, typeClient: entete.type_client, nature: entete.nature_operation, statutTva,
    numeroTvaAttribue: jugementMentions?.mentions?.numero_tva_attribue ?? null,
    numeroTvaDuVendeur: jugementMentions?.mentions ? jugementMentions.mentions.numero_tva_imprime ?? null : undefined,
    montantTva: entete.montant_tva, tauxDesLignes: lignesValides.map((l) => l.taux_tva),
    mentionDuDossier: mentionTva(statutTva, articleExoneration), mentionsLegales,
  })
  const refusInterBrouillon = jugementInter.refusDeLEnregistrement
  const refusInterValidation = jugementInter.refusDeLaValidation

  // Rend ce qu'elle a lu (nul sur un échec, ou quand une lecture plus récente l'a devancée) : une création coupée se juge dessus.
  async function relireContacts(): Promise<LectureDesContacts | null> {
    const courante = commencerRelireContacts()
    try {
      const lu = await lireLesContacts(dossierId)
      if (!courante()) return null
      if (dossierAffiche.current === dossierId) setLectureContacts({ cle: dossierId, lu })
      return lu
    } catch (e) {
      if (!courante()) return null
      if (dossierAffiche.current === dossierId) {
        setLectureContacts({ cle: dossierId, echec: e })
      }
      return null
    }
  }

  // Le verrou de l'écriture du client, en `useRef` et POSÉ AVANT LE `try` : relâché dans le `finally`, APRÈS la relecture des contacts,
  // relue aussi sur un refus. Il s'efface devant l'enregistrement de la facture et devant un geste d'article, qui s'effacent devant lui.
  // `surCoupure` : comme pour l'article, une création dont la réponse s'est perdue se juge sur la liste relue AVANT que le verrou ne
  // tombe (jourb-11#1, seconde relecture du 01/01/2027 : un second clic créait un second client sans SIRET).
  async function sousVerrouContact<T>(
    repli: string, ecrire: () => Promise<T>, message: (ecrit: T) => string,
    surCoupure?: (relue: LectureDesContacts | null) => void,
  ): Promise<T | null> {
    if (gesteContactEnCours.current || gesteArticleEnCours.current || enregistrementEnCours.current) return null
    gesteContactEnCours.current = true
    setContactOccupe(true)
    setErreurContact(null)
    setMessageContact(null)
    let resultat: T | null = null
    let coupe = false
    try {
      const ecrit = await ecrire()
      setMessageContact(message(ecrit))
      resultat = ecrit
    } catch (e) {
      // Le refus de la base se lit sous ses mots, réécrits pour le client quand ils parlent du « dossier » ; une coupure se dit.
      coupe = estUneCoupureDuReseau(e)
      setErreurContact(pourLEspace(espace, coupe ? refusDUnGesteDesVentes(e, repli) : messageErreur(e, repli)))
    } finally {
      const relue = await relireContacts()
      if (coupe && surCoupure) surCoupure(relue)
      gesteContactEnCours.current = false
      setContactOccupe(false)
    }
    return resultat
  }

  function ouvrirFenetreContact(fenetre: FenetreContact) {
    setErreurContact(null)
    setMessageContact(null)
    setFenetreContact(fenetre)
  }

  function appliquerChoixContact(contact: SourceDuChoix, choix: ChoixDeContact) {
    const { client } = choix
    setTiersNom(client.tiersNom)
    setTiersAdresse(client.tiersAdresse)
    setTiersSiret(client.tiersSiret)
    setMentions((m) => mentionsAvecLeClient(m, client))
    // Sans délai, ou sans date d'émission lisible, l'échéance saisie reste.
    if (choix.echeance?.date != null) setDateEcheance(choix.echeance.date)
    setContactChoisi(contact.id)
    setSuiviEcheance(suiviDeLEcheance(contact, choix, dateEmission))
  }

  // Un client déjà saisi ne se remplace qu'après une confirmation qui nomme ce qui part ; une saisie vide se remplit sans.
  function choisirContact(contact: ContactNomme) {
    const choix = choixDeContact(contact, dateEmission)
    const remplace = ceQueLeChoixDeContactRemplace(clientSaisi, dateEcheance, choix)
    if (remplace.length > 0) { setFenetreContact({ genre: 'remplacer', contact, choix, remplace }); return }
    appliquerChoixContact(contact, choix)
    setFenetreContact(null)
  }

  // LM3 : le choix d'une fiche liée remplit le client par l'identité que son dossier donne (`choixDeFicheLiee`), et suit le
  // même chemin qu'un contact : la confirmation qui nomme ce qui part, puis la provenance (`contact_id`, la fiche).
  function choisirFicheLiee(f: FicheLieeAChoisir) {
    const choix: ChoixDeContact = { client: f.choix.client, echeance: f.choix.echeance }
    const source = { id: f.fiche.id, nom: f.nom }
    const remplace = ceQueLeChoixDeContactRemplace(clientSaisi, dateEcheance, choix)
    if (remplace.length > 0) { setFenetreContact({ genre: 'remplacer', contact: source, choix, remplace }); return }
    appliquerChoixContact(source, choix)
    setFenetreContact(null)
  }

  function recalculerEcheance() {
    if (echeanceDuContact == null) return
    setDateEcheance(echeanceDuContact.date)
    setSuiviEcheance({ nom: echeanceDuContact.nom, delai: echeanceDuContact.delai, emission: dateEmission })
  }

  async function enregistrerCommeContact(saisie: SaisieContact) {
    if (contactsEntiers == null) return
    // Seconde ceinture : le bouton est déjà grisé sous ce refus.
    const refus = refusDeLaSaisieContact(dossierId, articleExoneration, { nouveau: true }, saisie, contactsEntiers)
    if (refus) {
      setErreurContact(pourLEspace(espace, refus.message))
      return
    }
    // Un client NEUF ne se refait pas à l'aveugle : le nom saisi, tel que la base le range (sans blancs aux bords), et les clients lus
    // avant le geste. Coupée, la relecture tranche : faite, la facture prend le client relu et la fenêtre se ferme ; absente, elle
    // reste et la saisie se refait ; non tranchée, elle se ferme sur la phrase « peut-être enregistré », dite hors d'elle.
    const nom = saisie.nom.trim()
    const avant = new Set(contactsEntiers.map((c) => c.id))
    const reconnue = (c: Contact) => (c.nom ?? '').trim() === nom
    const ecrit = await sousVerrouContact(
      'Le client n’a pas pu être enregistré.',
      () => enregistrerContact(dossierId, null, saisieQuiPart(saisie)),
      // Une saisie de ce fichier n'est jamais liée : la ligne rendue porte son nom, sinon rien ne se nomme.
      (c) => (contactNomme(c) ? `Client « ${nomDansUnRefus(c.nom)} » enregistré.` : 'Client enregistré.'),
      (relue) => {
        const issue = issueDUneCreationCoupee(avant, relue, 1, reconnue)
        const phrase = phraseDeLaCreationCoupee(issue, 'client', espace)
        if (issue === 'faite') {
          const trouve = relue?.lignes.find((c) => !avant.has(c.id) && reconnue(c)) ?? null
          if (trouve) {
            setContactChoisi(trouve.id)
            setSuiviEcheance(null)
          }
          setErreurContact(null)
          setMessageContact(phrase)
          setFenetreContact(null)
        } else if (issue === 'absente') setErreurContact(phrase)
        else setFenetreContact(null)
      },
    )
    if (ecrit) {
      // Le client de la facture prend le nouveau contact pour provenance ; son échéance, elle, n'a pas de délai à suivre.
      setContactChoisi(ecrit.id)
      setSuiviEcheance(null)
      setFenetreContact(null)
    }
  }

  // Ce que le client offre sous son champ : ses deux gestes, et le contact d'où il vient.
  function gestesDuClient() {
    if (!CONTACTS_EXPORTES || contactsEntiers == null) return null
    const peutEnregistrer = contactDeLaSaisie == null && ficheDeLaSaisie == null && peutEnregistrerCommeContact(clientSaisi)
    return (
      <>
        {contactDeLaSaisie && (
          <span className="muted" style={{ fontSize: '0.78rem' }}>Client du fichier : {nomDansUnRefus(contactDeLaSaisie.nom)}</span>
        )}
        {ficheDeLaSaisie && (
          <span className="muted" style={{ fontSize: '0.78rem' }}>Client relié à son dossier : {nomDansUnRefus(ficheDeLaSaisie.nom)}</span>
        )}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {nombreDeContactsEnCours + fichesAChoisir.offertes.length > 0 && (
            <button
              type="button" className="btn btn-outline btn-sm" disabled={gesteBloque} aria-label="Choisir un client" ref={boutonDeChoixDuClient}
              onClick={() => ouvrirFenetreContact({ genre: 'choix' })}
            >
              Choisir un client
            </button>
          )}
          {peutEnregistrer && (
            <button
              type="button" className="btn btn-outline btn-sm" disabled={gesteBloque || refusDesSoins != null} aria-label="Enregistrer ce client"
              title={refusDesSoins ? pourLEspace(espace, refusDesSoins.message) : undefined}
              onClick={() => ouvrirFenetreContact({ genre: 'saisie', depart: saisieDuClient(clientSaisi) })}
            >
              Enregistrer ce client
            </button>
          )}
        </div>
        {/* Le refus des soins se lit aussi sous le bouton : une infobulle ne se voit pas au doigt. */}
        {peutEnregistrer && refusDesSoins && (
          <span className="muted" style={{ fontSize: '0.78rem' }}>{pourLEspace(espace, refusDesSoins.message)}</span>
        )}
      </>
    )
  }

  async function enregistrer(statutCible: 'brouillon' | 'validee') {
    if (!tiersNom.trim()) {
      setError('Le nom du client est obligatoire.')
      return
    }
    // Seconde ceinture : les deux boutons sont grisés sous ce refus, dit sous les lignes.
    if (refusDesChampsDesLignes) {
      setError(refusDesChampsDesLignes)
      return
    }
    if (lignesValides.length === 0) {
      // Le cabinet se vouvoie, le client se tutoie (NEUF4-Q1 (A)).
      setError(espace === 'client' ? 'Ajoute au moins une ligne avec une désignation et une quantité.'
        : 'Ajoutez au moins une ligne avec une désignation et une quantité.')
      return
    }
    // Seconde ceinture : le bouton de validation est déjà grisé sur ce refus.
    if (statutCible === 'validee' && refusTaxe) {
      setError(refusTaxe)
      return
    }
    if (statutCible === 'validee' && refusDuTotal) {
      setError(refusDuTotal)
      return
    }
    if (statutCible === 'validee' && refusConformite) {
      setError(refusConformite)
      return
    }
    // Seconde ceinture : le bouton de validation est déjà grisé sur ce refus, dit avant le clic dans l'espace du client.
    if (statutCible === 'validee' && refusDuStatut) {
      setError(refusDuStatut.message)
      return
    }
    // Seconde ceinture : les deux boutons sont déjà grisés sur un refus d'une remise (RL3), dit avant le clic sous les lignes.
    if (refusDeLaRemise) {
      setError(refusDeLaRemise)
      return
    }
    // Les boutons sont déjà grisés : la base refuserait la saisie, et son message ne dirait pas quel champ corriger.
    if (refusMentions.length > 0) {
      setError(refusMentions[0])
      return
    }
    // Seconde ceinture : les boutons sont déjà grisés sur un refus neuf (étape A7b), dit avant le clic — la provenance et un
    // IBAN dans un texte pour tout enregistrement, puis ce qui retient ou refuse la validation.
    if (refusFigeBrouillon) {
      setError(refusFigeBrouillon)
      return
    }
    if (statutCible === 'validee' && refusFigeValidation) {
      setError(refusFigeValidation)
      return
    }
    // Seconde ceinture : le bouton de validation est déjà grisé sur une date vidée, puis sur un refus de la date, dits avant le clic.
    if (statutCible === 'validee' && refusSansDate) {
      setError(refusSansDate)
      return
    }
    if (statutCible === 'validee' && refusDeLaDate) {
      setError(refusDeLaDate.message)
      return
    }
    // Seconde ceinture : de même sur l'adresse du client (JJ-Q4), qui suit la date dans l'ordre de la base, puis sur la
    // ligne à 0 % d'un redevable sans article (A7C-Q1).
    if (statutCible === 'validee' && refusDeLAdresse) {
      setError(refusDeLAdresse.message)
      return
    }
    if (statutCible === 'validee' && refusDeLaLigne) {
      setError(refusDeLaLigne.message)
      return
    }
    // Seconde ceinture : les boutons sont déjà grisés sur un refus du client établi hors de France (étape e7b).
    if (refusInterBrouillon || (statutCible === 'validee' && refusInterValidation)) {
      setError(refusInterBrouillon ?? refusInterValidation)
      return
    }
    // Seconde ceinture : le bouton de validation est déjà grisé sur un refus de la source, dit avant le clic.
    if (statutCible === 'validee' && jugementSource.refus) {
      setError(jugementSource.refus)
      return
    }
    // Seconde ceinture : le bouton de validation est déjà grisé sur un refus de l'acompte ou de la finale (étape P5b5b).
    if (statutCible === 'validee' && refusDeLAcompte) {
      setError(refusDeLAcompte)
      return
    }
    if (enregistrementEnCours.current || gesteArticleEnCours.current || gesteContactEnCours.current || peutEtreCreee) return
    // Une facture adressée à une entreprise ou à un organisme public, que rien ne pourrait plus transmettre une fois
    // validée : la validation se confirme, et la confirmation dit ce qu'on perd. Une facture source aussi : la phrase du module
    // dit quand elle comptera (étape VF8c) — une seule confirmation, qui dit les deux.
    //
    // Depuis l'étape A7b, chaque validation se confirme, et la confirmation NOMME ce que la facture figera et imprimera — le nom
    // légal, l'identité, le numéro de TVA, les conditions de paiement, le RIB confirmé ou qu'il n'y en a pas, le logo —, au
    // paragraphe qui précède la question.
    // La facture d'acompte ou la finale (étape P5b5b) : le premier paragraphe nomme ce qui part. Rien sur une autre facture.
    const deLAcompte = statutCible === 'validee' ? confirmationDeLaValidation(acompte, lignesQuiPartent) : null
    // Le client établi hors de France (étape e7b) : la confirmation nomme ce que la validation figera de lui, au même paragraphe.
    const figerInter = statutCible === 'validee' ? confirmationInternationale(qp) : null
    const figerMentions = statutCible === 'validee' && jugementMentions?.mentions
      ? pourLEspace(espace, confirmationDesMentions(jugementMentions.mentions, entete.emetteur_nom, false))
      : null
    const mandatTexte = statutCible === 'validee' ? avisDuMandat : null
    // La case « déjà payée » cochée (MANQ2-Q1 (A)) : le cadre où la facture partira, et qu'elle se fige.
    const dejaPayeeTexte = statutCible === 'validee' ? confirmationDeLaCaseDejaPayee(champDejaPayee.deja_payee === true, mentions.nature) : null
    const figerTexte = [figerMentions, figerInter == null ? null : pourLEspace(espace, figerInter), mandatTexte,
      dejaPayeeTexte == null ? null : pourLEspace(espace, dejaPayeeTexte)]
      .filter((t) => t != null).join('\n\n')
    const figer = figerTexte ? `\n\n${figerTexte}` : ''
    // FACT-CONFIRM-Q1 (A) : la confirmation d'une validation s'ouvre sur la facture elle-même — son client, son total TTC et sa
    // date, tels qu'ils partent (lib/teteDeLaConfirmation.ts).
    const piece = statutCible === 'validee'
      ? `${teteDeLaConfirmation({ type: 'facture', client: entete.tiers_nom, montantTtc: entete.montant_ttc, dateEmission: entete.date_emission })}\n\n`
      : ''
    const tete = `${piece}${deLAcompte ? `${pourLEspace(espace, deLAcompte)}\n\n` : ''}`
    if (statutCible === 'validee' && nonTransmissible) {
      const premier = pourLEspace(espace, nonTransmissible.refus[0] ?? 'régler la TVA, comme le formulaire le signale.')
      const n = nonTransmissible.refus.length + nonTransmissible.ailleurs
      const points = n === 1 ? 'un point à compléter :' : `${n} points à compléter, dont :`
      // La phrase de la source dit déjà qu'une facture validée ne se corrige plus que par un avoir.
      const suite = jugementSource.confirmation
        ? `${jugementSource.confirmation}${figer}\n\nLa valider quand même ?`
        : figer
          ? `Une facture validée ne se corrige plus que par un avoir.${figer}\n\nLa valider quand même ?`
          : 'Une facture validée ne se corrige plus que par un avoir. La valider quand même ?'
      if (!window.confirm(`${tete}Validée ainsi, cette facture ne pourra pas partir par une plateforme agréée — ${points} ${premier}\n\n${suite}`)) return
    } else if (statutCible === 'validee' && jugementSource.confirmation) {
      if (!window.confirm(`${tete}${jugementSource.confirmation}${figer}\n\nLa valider ?`)) return
    } else if (figer) {
      if (!window.confirm(`${tete}${figer.slice(2)}\n\nLa valider ?`)) return
    } else if (deLAcompte) {
      if (!window.confirm(`${tete}La valider ?`)) return
    }
    enregistrementEnCours.current = true
    setSaving(statutCible === 'validee' ? 'validation' : 'brouillon')
    setError(null)
    try {
      // En-tête, remplacement complet des lignes et, le cas échéant, numéro et validation : un seul
      // appel, une seule transaction côté base (voir la migration enregistrer_facture_transactionnel).
      // C'étaient auparavant trois à cinq écritures indépendantes, dont chacune pouvait échouer seule
      // et laisser la facture à mi-chemin — lignes doublées, ou numéro consommé sans être posé sur la
      // facture, c'est-à-dire un trou dans une suite annuelle qui ne doit pas en avoir.
      //
      // Le remplacement complet des lignes reste préféré à un diff ligne à ligne : une facture en a
      // rarement plus de quelques-unes.
      await enregistrerFacture(dossierId, facture?.id ?? null, entete, lignesQuiPartent, statutCible === 'validee')

      // Hors transaction à dessein : mémoriser l'adresse sur le dossier est un confort, sans rapport
      // avec l'intégrité de la facture, et son échec ne doit pas la remettre en cause.
      if (onAdresseUpdated && enregistrerAdresseDossier && emetteurAdresse.trim()) {
        // La ligne rendue se lit, et un échec se DIT (audit du 28/11/2026) : la case cochée promettait l'adresse au dossier, et
        // une mise à jour refusée ou que la base n'applique pas se taisait — la facture, elle, reste enregistrée.
        // La version du dossier que la base y pose se rend aussi (VERS-Q2) : la page la garde, et le geste suivant d'un autre
        // onglet sur le dossier part d'elle. Elle ne se retient pas ici : l'adresse saisie dans la facture remplace celle du dossier.
        const { data: adresseEcrite, error: adresseError } = await supabase.from('dossiers').update({ adresse: emetteurAdresse.trim() })
          .eq('id', dossierId).select(LIGNE_ECRITE_ET_SA_VERSION).maybeSingle()
        if (!adresseError && adresseEcrite) onAdresseUpdated(emetteurAdresse.trim(), versionRendue(adresseEcrite))
        // Une réponse perdue (relecture adverse du 12/12/2026) : la base a peut-être écrit l'adresse ; « n'a pas été retenue »,
        // suivi de la phrase de la coupure, se contredisait.
        else if (estUneCoupureDuReseau(adresseError)) {
          window.alert('La facture est enregistrée. La connexion à internet s’est coupée avant la réponse : l’adresse est peut-être retenue sur le dossier, à vérifier dans l’onglet Informations.')
        } else window.alert(`La facture est enregistrée, mais l’adresse n’a pas été retenue sur le dossier : ${adresseError ? messageErreur(adresseError, 'refus de la base') : 'la base ne l’a pas laissé écrire'}.`)
      }

      onSaved()
      onClose()
    } catch (err) {
      const coupee = venteCoupee(espace, err, statutCible === 'validee' ? 'validation' : 'brouillon')
      if (coupee === null) setError(messageErreur(err))
      else {
        if (facture == null) setPeutEtreCreee(true)
        setError(coupee)
        await onSaved()
      }
    } finally {
      enregistrementEnCours.current = false
      setSaving(null)
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    enregistrer('brouillon')
  }

  return (
    <div style={overlayStyle}>
      <div ref={fenetre} className="card" role="dialog" aria-modal="true" aria-labelledby="fenetre-vente-facture" style={{ width: 'min(680px, 95vw)', maxHeight: '92vh', overflowY: 'auto' }}>
        <h2 id="fenetre-vente-facture" style={{ marginTop: 0 }}>{facture ? 'Modifier le brouillon' : 'Nouvelle facture'}</h2>
        {chargementLignes ? (
          <p className="muted">Chargement…</p>
        ) : lignesIllisibles ? (
          <>
            {/* La phrase d'abord, le message de la base entre parenthèses au cabinet, en infobulle au client (PRAT3-Q1, PRAT-Q1). */}
            <p className="error-text" title={motifSelonLEspace(espace, lignesIllisibles).infobulle}>
              {motifSelonLEspace(espace, lignesIllisibles).texte} Le formulaire reste fermé : l'enregistrement remplace les lignes de
              la facture, donc ouvrir ce brouillon sans les avoir lues reviendrait à les effacer.
              {espace === 'client' ? 'Réessaie' : 'Réessayez'} — la facture, elle, n'est pas touchée.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-outline" onClick={onClose}>Fermer</button>
            </div>
          </>
        ) : acompte.etat === 'retenu' ? (
          // L'acompte du brouillon n'est pas lu (étape P5b5b) : on ne sait pas si ses lignes se retouchent, ni ce que sa
          // validation refuserait — rien n'est offert.
          <>
            <p className="error-text">{pourLEspace(espace, acompte.avis)}</p>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-outline" onClick={onClose}>Fermer</button>
            </div>
          </>
        ) : (
          <form onSubmit={handleSubmit}>
            {adresseDuDossierSeule ? (
              // « Mes ventes » (étape A7b, A7-Q2) : l'émetteur est le dossier, que le cabinet renseigne — montré, plus saisi.
              <div className="field">
                <span className="muted" style={{ display: 'block', fontSize: '0.85rem' }}>Émetteur</span>
                <strong>{dossierNom}</strong>
                {dossierSiret?.trim() && <div className="muted">SIRET {dossierSiret}</div>}
                {dossierAdresse?.trim() && <div className="muted" style={{ whiteSpace: 'pre-line' }}>{dossierAdresse.trim()}</div>}
                {(!dossierSiret?.trim() || !dossierAdresse?.trim()) && (
                  <span className="muted" style={{ fontSize: '0.8rem' }}>
                    {!dossierSiret?.trim() && !dossierAdresse?.trim()
                      ? 'Ton cabinet n’a pas encore enregistré le SIRET ni l’adresse de ton activité'
                      : !dossierSiret?.trim()
                        ? 'Ton cabinet n’a pas encore enregistré le SIRET de ton activité'
                        : 'Ton cabinet n’a pas encore enregistré l’adresse de ton activité'}
                    {' : ton brouillon s’enregistre, mais ta facture ne se validera qu’une fois qu’il l’aura fait.'}
                  </span>
                )}
              </div>
            ) : (
            <div className="field">
              <label htmlFor="emetteur-adresse">Adresse de l'émetteur ({dossierNom}{dossierSiret ? ` — SIRET ${dossierSiret}` : ''})</label>
              <textarea id="emetteur-adresse" rows={2} value={emetteurAdresse} onChange={(e) => setEmetteurAdresse(e.target.value)} placeholder="Numéro, rue, code postal, ville" />
              {onAdresseUpdated ? (
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4, fontWeight: 400 }}>
                  <input type="checkbox" checked={enregistrerAdresseDossier} onChange={(e) => setEnregistrerAdresseDossier(e.target.checked)} />
                  <span className="muted" style={{ fontSize: '0.8rem' }}>Enregistrer comme adresse du dossier (proposée par défaut la prochaine fois)</span>
                </label>
              ) : !dossierAdresse?.trim() && (
                <span className="muted" style={{ fontSize: '0.8rem' }}>
                  Ton cabinet n’a pas encore enregistré l’adresse de ton activité : saisis-la ici pour cette facture, et
                  demande-lui de l’enregistrer pour les suivantes.
                </span>
              )}
            </div>
            )}

            <div className="field-row">
              <div className="field">
                <label htmlFor="tiers-nom">Client</label>
                <input id="tiers-nom" required value={tiersNom} onChange={(e) => setTiersNom(e.target.value)} />
                {gestesDuClient()}
              </div>
              <div className="field">
                <label htmlFor="type-client">Le client est</label>
                <select id="type-client" value={mentions.typeClient} onChange={(e) => majMentions({ typeClient: e.target.value as SaisieMentions['typeClient'] })}>
                  <option value="">— à préciser —</option>
                  <option value="assujetti">une entreprise établie en France</option>
                  <option value="organisme_public">un organisme public (Chorus Pro)</option>
                  {espace === 'cabinet'
                    ? <option value="non_assujetti">un particulier, ou un autre non-assujetti</option>
                    : <option value="non_assujetti">{libelleTypeContact(espace, 'non_assujetti')}</option>}
                  <option value="etranger">établi hors de France</option>
                </select>
              </div>
            </div>
            {CONTACTS_EXPORTES && (contactsCourants == null
              ? <p className="muted" style={{ marginTop: 0 }}>Clients : Chargement…</p>
              : 'echec' in contactsCourants
                ? (
                  <p className="error-text" style={{ marginTop: 0 }} title={lectureRatee('clients', contactsCourants.echec).infobulle}>
                    {lectureRatee('clients', contactsCourants.echec).texte} Aucun client ne peut être choisi ni enregistré d’ici ;
                    {espace === 'client' ? ' rouvre' : ' rouvrez'} la facture pour les relire.
                  </p>
                )
                : (
                  <>
                    <BandeauLecturePartielle
                      quoi={espace === 'client' ? 'Tes clients' : 'Les clients du dossier'} accord="lus"
                      motif={contactsCourants.lu.complete ? null : (contactsCourants.lu.motif ?? 'lecture incomplète')}
                      consequence={CONSEQUENCE_CONTACTS_PARTIELS} technique={espace === 'cabinet'}
                    />
                    {contactsEntiers != null && nombreDeContactsEnCours === 0 && (
                      <p className="muted" style={{ marginTop: 0 }}>{phraseDuFichierVide(espace)}</p>
                    )}
                  </>
                ))}
            {messageContact && <p role="status" style={{ marginTop: 0 }}>{messageContact}</p>}
            {erreurContact && !fenetreContact && <p className="error-text" role="alert" style={{ marginTop: 0 }}>{erreurContact}</p>}
            {refusDesSoins && <p className="note-info" role="note">{infoDesSoinsDansLaFacture(espace, refusDesSoins.cle)}</p>}
            <div className="field-row">
              {sirenOuvert(mentions.typeClient) && (
                <div className="field">
                  <label htmlFor="tiers-siren">SIREN du client{versEntreprise(mentions.typeClient) ? '' : ' (s’il en a un)'}</label>
                  <input id="tiers-siren" inputMode="numeric" value={mentions.siren} onChange={(e) => majMentions({ siren: e.target.value })} />
                </div>
              )}
              <div className="field">
                <label htmlFor="tiers-siret">
                  SIRET du client{mentions.typeClient === 'organisme_public' ? ' (celui du service destinataire)' : ' (optionnel)'}
                </label>
                <input id="tiers-siret" value={tiersSiret} onChange={(e) => changerSiret(e.target.value)} />
              </div>
            </div>
            <div className="field">
              <label htmlFor="tiers-adresse">Adresse du client</label>
              <textarea id="tiers-adresse" rows={2} value={tiersAdresse} onChange={(e) => setTiersAdresse(e.target.value)} />
            </div>
            {versEntreprise(mentions.typeClient) && (
              <div className="field">
                <label htmlFor="tiers-adresse-electronique">Adresse de facturation électronique (optionnel)</label>
                <input
                  id="tiers-adresse-electronique"
                  value={mentions.adresseElectronique}
                  onChange={(e) => majMentions({ adresseElectronique: e.target.value })}
                  placeholder={espace === 'client' ? 'n° SIREN, ou l’adresse que ton client t’a donnée' : 'SIREN, SIREN_SIRET ou SIREN_suffixe'}
                />
                <span className="muted" style={{ fontSize: '0.78rem' }}>
                  Telle que l’annuaire de la facturation électronique la publie ; sans elle, la facture part à l’adresse de son SIREN.
                </span>
              </div>
            )}
            {mentions.typeClient === 'organisme_public' && (
              <div className="field-row">
                <div className="field">
                  <label htmlFor="code-service">Code service (s’il le demande)</label>
                  <input id="code-service" value={mentions.codeService} onChange={(e) => majMentions({ codeService: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="numero-engagement">Numéro d’engagement (s’il le demande)</label>
                  <input id="numero-engagement" value={mentions.numeroEngagement} onChange={(e) => majMentions({ numeroEngagement: e.target.value })} />
                </div>
              </div>
            )}
            {/* LE CLIENT ÉTABLI HORS DE FRANCE (étape e7b, sous `FACTURE_INTERNATIONALE_EXPORTEE`) : pour une entreprise établie
                hors de France ou un particulier, le pays, le numéro de TVA (l'entreprise seule) et le régime, d'où vient la
                mention que la facture imprimera. Un particulier établi en France laisse le pays vide : rien ne part. */}
            {internationaleOuverte(mentions.typeClient) && (
              <div className="field-row">
                <div className="field">
                  <label htmlFor="client-pays">
                    {mentions.typeClient === 'etranger' ? 'Pays où le client est établi (deux lettres)' : 'Pays où le particulier est établi, s’il est hors de France (deux lettres)'}
                  </label>
                  <input
                    id="client-pays" maxLength={2} autoCapitalize="characters" value={international.pays}
                    onChange={(e) => setInternational((s) => ({ ...s, pays: e.target.value }))}
                  />
                </div>
                {numeroDeTvaOuvert(mentions.typeClient) && (
                  <div className="field">
                    <label htmlFor="client-numero-tva">Numéro de TVA du client (s’il en a un)</label>
                    <input
                      id="client-numero-tva" autoCapitalize="characters" value={international.numeroTva}
                      onChange={(e) => setInternational((s) => ({ ...s, numeroTva: e.target.value }))}
                    />
                  </div>
                )}
                <div className="field">
                  <label htmlFor="regime-international">Régime de l’opération</label>
                  <select
                    id="regime-international" value={international.regime}
                    onChange={(e) => setInternational((s) => ({ ...s, regime: e.target.value as SaisieInternationaleEcran['regime'] }))}
                  >
                    <option value="">— à préciser —</option>
                    {OPTIONS_DES_REGIMES.map((o) => <option key={o.valeur} value={o.valeur}>{o.libelle}</option>)}
                  </select>
                  {mentionDuRegimeDite(qp.regime) && <span className="muted" style={{ fontSize: '0.8rem' }}>{pourLEspaceSiTexte(espace, mentionDuRegimeDite(qp.regime))}</span>}
                </div>
              </div>
            )}
            {refusInterBrouillon && <p className="error-text" role="alert">{pourLEspace(espace, refusInterBrouillon)}</p>}
            {/* Le bon de commande d'une entreprise (A7B-Q3 ; C. com., art. L441-9, I) : la base l'accepte de tout acheteur
                depuis A7a, l'aperçu l'imprime et la facture électronique le transmet (BT-13). */}
            {mentions.typeClient !== 'organisme_public' && bonDeCommandeOuvert(mentions.typeClient, 'facture') && (
              <div className="field-row">
                <div className="field">
                  <label htmlFor="numero-engagement">Numéro du bon de commande (s’il en a établi un)</label>
                  <input id="numero-engagement" value={mentions.numeroEngagement} onChange={(e) => majMentions({ numeroEngagement: e.target.value })} />
                </div>
              </div>
            )}

            <div className="field-row">
              <div className="field">
                <label htmlFor="date-emission">Date d'émission</label>
                <input id="date-emission" type="date" required value={dateEmission} onChange={(e) => setDateEmission(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="date-echeance">Date d'échéance{versEntreprise(mentions.typeClient) ? '' : ' (optionnel)'}</label>
                <input id="date-echeance" type="date" value={dateEcheance} onChange={(e) => setDateEcheance(e.target.value)} />
              </div>
            </div>
            {avisDeLaDatePassee && (
              <p className="alerte-tva" role="status" data-avis="date-d-emission-passee" style={{ marginTop: 0, marginBottom: 12 }}>{pourLEspace(espace, avisDeLaDatePassee)}</p>
            )}
            {avisDeLEcheance && (
              <p className="alerte-tva" role="status" data-avis="echeance-anterieure" style={{ marginTop: 0, marginBottom: 12 }}>{pourLEspace(espace, avisDeLEcheance)}</p>
            )}
            {avisDuDelai && (
              <p className="alerte-tva" role="status" style={{ marginTop: 0, marginBottom: 12 }}>{pourLEspace(espace, avisDuDelai)}</p>
            )}
            {avisDuMandat && (
              <p className="alerte-tva" role="status" data-avis="mandat-de-facturation" style={{ marginTop: 0, marginBottom: 12 }}>{avisDuMandat}</p>
            )}
            {echeanceDuContact && (
              <p className="alerte-tva" role="status" style={{ marginTop: 0, marginBottom: 12 }}>
                {phraseDeLEcheanceARecalculer(echeanceDuContact)}{' '}
                <button type="button" className="btn btn-outline btn-sm" onClick={recalculerEcheance}>Recalculer l’échéance</button>
              </p>
            )}
            <div className="field-row">
              <div className="field">
                <label htmlFor="nature-operation">La facture porte sur</label>
                <select id="nature-operation" value={mentions.nature} onChange={(e) => majMentions({ nature: e.target.value as SaisieMentions['nature'] })}>
                  <option value="">— à préciser —</option>
                  <option value="services">des prestations de services</option>
                  <option value="biens">des livraisons de biens</option>
                  <option value="mixte">des biens et des services</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="prestation">Date de la livraison ou de la prestation</label>
                <select id="prestation" value={mentions.prestation} onChange={(e) => majMentions({ prestation: e.target.value as SaisieMentions['prestation'] })}>
                  <option value="facture">celle de la facture</option>
                  <option value="date">un autre jour</option>
                  <option value="periode">une période</option>
                </select>
              </div>
            </div>
            {mentions.prestation === 'date' && (
              <div className="field">
                <label htmlFor="date-prestation">Livrée ou achevée le</label>
                <input id="date-prestation" type="date" value={mentions.datePrestation} onChange={(e) => majMentions({ datePrestation: e.target.value })} />
              </div>
            )}
            {mentions.prestation === 'periode' && (
              <div className="field-row">
                <div className="field">
                  <label htmlFor="periode-debut">Du</label>
                  <input id="periode-debut" type="date" value={mentions.periodeDebut} onChange={(e) => majMentions({ periodeDebut: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="periode-fin">Au</label>
                  <input id="periode-fin" type="date" value={mentions.periodeFin} onChange={(e) => majMentions({ periodeFin: e.target.value })} />
                </div>
              </div>
            )}
            {avisDeLaDateDeFacture && (
              <p className="alerte-tva" role="status" style={{ marginTop: 0, marginBottom: 12 }}>{pourLEspace(espace, avisDeLaDateDeFacture)}</p>
            )}
            {avisDeLaNote && (
              <p className="alerte-tva" role="status" data-avis="note-au-particulier" style={{ marginTop: 0, marginBottom: 12 }}>{pourLEspace(espace, avisDeLaNote)}</p>
            )}
            {/* La facture déjà payée à son émission (MANQ2-Q1 (A)) : offerte le drapeau levé, là où la base l'accepte ; la phrase dit
                le cadre qu'elle donne et ce qu'elle n'écrit pas, avant le clic. */}
            {caseDejaPayee && (
              <div className="field" data-case="deja-payee">
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 400 }}>
                  <input id="deja-payee" type="checkbox" checked={dejaPayee} onChange={(e) => setDejaPayee(e.target.checked)} />
                  Facture déjà payée à son émission
                </label>
                <p className="muted" style={{ marginTop: 4, marginBottom: 12 }}>{pourLEspace(espace, phraseDeLaCaseDejaPayee(mentions.nature))}</p>
              </div>
            )}
            {livraisonOuverte(mentions.nature) && (
              <div className="field">
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 400 }}>
                  <input
                    id="livraison-ailleurs"
                    type="checkbox"
                    checked={mentions.livraisonAilleurs}
                    onChange={(e) => majMentions({ livraisonAilleurs: e.target.checked })}
                  />
                  Les biens sont livrés ailleurs qu’à l’adresse du client
                </label>
                {mentions.livraisonAilleurs && (
                  <>
                    <div className="field" style={{ marginTop: 8 }}>
                      <label htmlFor="livraison-adresse">Adresse de livraison</label>
                      <input id="livraison-adresse" value={mentions.livraisonAdresse} onChange={(e) => majMentions({ livraisonAdresse: e.target.value })} />
                    </div>
                    <div className="field-row">
                      <div className="field">
                        <label htmlFor="livraison-code-postal">Code postal</label>
                        <input id="livraison-code-postal" value={mentions.livraisonCodePostal} onChange={(e) => majMentions({ livraisonCodePostal: e.target.value })} />
                      </div>
                      <div className="field">
                        <label htmlFor="livraison-ville">Ville</label>
                        <input id="livraison-ville" value={mentions.livraisonVille} onChange={(e) => majMentions({ livraisonVille: e.target.value })} />
                      </div>
                      <div className="field">
                        <label htmlFor="livraison-pays">Pays (deux lettres)</label>
                        <input id="livraison-pays" maxLength={2} value={mentions.livraisonPays} onChange={(e) => majMentions({ livraisonPays: e.target.value })} />
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
            {jugementSource.refus && <p className="error-text">{jugementSource.refus}</p>}
            {jugementSource.avis && <p className="note-info" role="note">{jugementSource.avis}</p>}
            {refusMentions.length > 0 && (
              <div className="error-text" role="alert">
                {refusMentions.map((r) => <p key={r} style={{ margin: '0 0 4px' }}>{pourLEspace(espace, r)}</p>)}
              </div>
            )}

            <div className="field">
              <label>Lignes</label>
              {/* Repliée en fiches sous 860 pixels d'enveloppe (08/10/2026), donc toujours : la fenêtre n'a jamais plus de 680 pixels.
                  La quantité, le prix, le taux et le bouton de retrait passaient derrière un défilement latéral — sur téléphone,
                  mais aussi à l'ordinateur, où « ✕ » sortait de 48 pixels —, et la ligne se remplissait à l'aveugle. Le cadre
                  entoure les fiches, qui gardent leur jeu (`table-empilable-en-carte`). */}
              <div className="table-scroll tableau-adaptable" style={{ border: '1px solid var(--color-border)', borderRadius: 8 }}>
                <table className="table-empilable table-empilable-en-carte">
                  <thead>
                    <tr>
                      <th>Désignation</th><th>Qté</th><th>PU HT</th><th>TVA %</th>{remisesOffertes && <th>Remise</th>}<th>Montant TTC</th>
                      {MENTIONS_FIGEES_EXPORTEES && <th>Unité, référence, nature</th>}<th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {lignes.map((l, i) => {
                      // Le TTC de la ligne, net de sa remise quand elle en porte une qui part (RL3) ; sans remise, celui d'hier.
                      const partante = lignesValides.findIndex((x) => x.cle === l.cle)
                      const remiseDeLaLigne = partante >= 0 ? remisesQuiPartent[partante] : SANS_REMISE
                      const refusDeCetteLigne = partante >= 0 ? refusDesRemisesParLigne[partante] : null
                      const brute = { quantite: nombreAffichable(l.quantite, QUANTITE_SIGNEE) ?? 0, prix_unitaire_ht: nombreAffichable(l.prix_unitaire_ht, PRIX_SIGNE) ?? 0, taux_tva: nombreAffichable(l.taux_tva, TAUX_DE_TVA) ?? 0 }
                      const c = remiseDeLaLigne.remise_centimes !== null
                        ? montantsEnregistres({ ...brute, ...remiseDeLaLigne }, false)
                        : calculerLigne(brute.quantite, brute.prix_unitaire_ht, brute.taux_tva)
                      // Une ligne d'acompte, ou la reprise d'un acompte par une finale (étape P5b5b) : montrée, pas retouchée.
                      const figee = lignesFigees || (acompte.etat === 'finale' && l.reprise_facture_id != null)
                      return (
                        <tr key={l.cle}>
                          {/* UN SEUL enfant : en fiche (téléphone), les enfants d'une cellule se rangent côte à côte de son libellé. Il prend la
                              place qu'avait le champ (`flex`, 62 % : index.css, « Un champ dans une fiche »), et le champ, que cette règle borne
                              aussi — à 62 % de SON parent —, remplit son enveloppe. */}
                          <td data-libelle="Désignation">
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: '1 1 auto', minWidth: 0, maxWidth: '62%' }}>
                              <input value={l.designation} disabled={figee} onChange={(e) => majLigne(i, { designation: e.target.value })} style={{ minWidth: 160, maxWidth: 'none', width: '100%' }} />
                              {figee ? null : articleDeLaLigne(l, i)}
                            </div>
                          </td>
                          <td data-libelle="Qté"><ChampNombre aria-label={`Quantité, ligne ${i + 1}`} regles={QUANTITE_SIGNEE} value={l.quantite} disabled={figee} onChange={(e) => majLigne(i, { quantite: e.target.value })} style={{ width: 65 }} /></td>
                          <td data-libelle="PU HT"><ChampNombre aria-label={`Prix unitaire HT, ligne ${i + 1}`} regles={PRIX_SIGNE} value={l.prix_unitaire_ht} disabled={figee} onChange={(e) => majLigne(i, { prix_unitaire_ht: e.target.value })} style={{ width: 85 }} /></td>
                          <td data-libelle="TVA %"><ChampNombre aria-label={`Taux de TVA, ligne ${i + 1}`} regles={TAUX_DE_TVA} value={l.taux_tva} disabled={figee} onChange={(e) => majLigne(i, { taux_tva: e.target.value })} style={{ width: 65 }} /></td>
                          {/* LA REMISE DE LA LIGNE (RL3) : un montant, ou un pourcentage du HT de la ligne dont le montant se montre avant
                              le clic (RL-Q1 (A) : seul le montant part), et son motif, obligatoire (RL-Q2 (A)). Un seul enfant, comme la
                              désignation. */}
                          {remisesOffertes && (
                            <td data-libelle="Remise">
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: '1 1 auto', minWidth: 0 }}>
                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                                  <ChampNombre
                                    aria-label={`Remise, ligne ${i + 1}`} regles={l.remise.en === 'euros' ? PRIX_POSITIF : POURCENTAGE_DE_REMISE} value={l.remise.valeur} disabled={figee}
                                    onChange={(e) => majLigne(i, { remise: { ...l.remise, valeur: e.target.value } })} style={{ width: 85 }}
                                  />
                                  <select
                                    aria-label={`Remise en, ligne ${i + 1}`} value={l.remise.en} disabled={figee}
                                    onChange={(e) => majLigne(i, { remise: { ...l.remise, en: e.target.value as SaisieDeRemise['en'] } })}
                                  >
                                    <option value="euros">€</option>
                                    <option value="pourcentage">%</option>
                                  </select>
                                </div>
                                {l.remise.en === 'pourcentage' && remiseDeLaLigne.remise_centimes !== null && (
                                  <span className="muted" data-remise-calculee style={{ fontSize: '0.8rem' }}>
                                    soit {formatMoney(remiseDeLaLigne.remise_centimes / 100)}
                                  </span>
                                )}
                                <input
                                  aria-label={`Motif de la remise, ligne ${i + 1}`} placeholder="Motif de la remise" value={l.remise.motif} disabled={figee}
                                  onChange={(e) => majLigne(i, { remise: { ...l.remise, motif: e.target.value } })} style={{ width: 160, maxWidth: '100%' }}
                                />
                                {/* Le refus de CETTE ligne, contre elle, sous les mots du module et son numéro affiché. */}
                                {refusDeCetteLigne && (
                                  <span className="error-text" data-refus-de-la-ligne="remise" style={{ fontSize: '0.8rem' }}>{pourLEspace(espace, refusDeCetteLigne)}</span>
                                )}
                              </div>
                            </td>
                          )}
                          <td data-libelle="Montant TTC">{formatMoney(c.montant_ttc)}</td>
                          {/* L'unité, la référence et la nature de la ligne (étape A7b), APRÈS les champs d'hier : ce qu'un article apporte,
                              modifiable ; une ligne saisie à la main les choisit. Un seul enfant, comme la désignation. */}
                          {MENTIONS_FIGEES_EXPORTEES && (
                            <td data-libelle="Unité, référence, nature">
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', flex: '1 1 auto', minWidth: 0 }}>
                                <select aria-label={`Unité, ligne ${i + 1}`} value={l.unite} disabled={figee} onChange={(e) => majLigne(i, { unite: e.target.value as LigneEdit['unite'] })}>
                                  <option value="">— unité —</option>
                                  {UNITES_ARTICLE.map((u) => <option key={u.code} value={u.code}>{u.libelle}</option>)}
                                </select>
                                <input
                                  aria-label={`Référence, ligne ${i + 1}`} placeholder="Référence" value={l.reference} disabled={figee}
                                  onChange={(e) => majLigne(i, { reference: e.target.value })} style={{ width: 120 }}
                                />
                                <select aria-label={`Nature, ligne ${i + 1}`} value={l.nature} disabled={figee} onChange={(e) => majLigne(i, { nature: e.target.value as LigneEdit['nature'] })}>
                                  <option value="">— nature —</option>
                                  {NATURES_ARTICLE.map((n) => <option key={n} value={n}>{n}</option>)}
                                </select>
                              </div>
                            </td>
                          )}
                          <td className="td-boutons">{figee ? null : <button type="button" className="btn btn-outline btn-sm" onClick={() => retirerLigne(i)} disabled={lignes.length === 1}>✕</button>}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              {lignesFigees ? null : <button type="button" className="btn btn-outline btn-sm" style={{ marginTop: 8 }} onClick={ajouterLigne}>+ Ligne</button>}
              {/* La facture d'acompte et la finale (étape P5b5b) : ce qui ne se retouche pas, dit, et la date du versement lue. */}
              {acompte.etat === 'acompte' && (
                <>
                  <p className="note-info" role="note" style={{ marginTop: 8 }}>{pourLEspace(espace, LIGNES_D_ACOMPTE_FIGEES)}</p>
                  <p className="muted" style={{ marginTop: 4 }}>
                    {acompte.dateVersement
                      ? `Facture d’acompte sur le devis ${acompte.devis.numero ?? ''} — acompte versé le ${formatDate(acompte.dateVersement)}.`
                      : `Facture d’acompte sur le devis ${acompte.devis.numero ?? ''} — versé le jour de la facture (aucune date de versement à part).`}
                  </p>
                </>
              )}
              {acompte.etat === 'finale' && lignes.some((l) => l.reprise_facture_id != null) && (
                <p className="note-info" role="note" style={{ marginTop: 8 }}>
                  Facture finale du devis {acompte.devis.numero ?? ''} : les lignes « Reprise de l’acompte … » se posent par la base, au
                  signe opposé de l’acompte ; elles ne se retouchent ni ne se retirent.
                </p>
              )}
              {/* La remise d'une ligne sur la chaîne d'un devis (RL5 bis ; RL-Q3 (A)) : la colonne n'est pas offerte, la base la
                  refuserait (`garder_remises_des_lignes`) ; le formulaire le dit, aux mots de la base. Drapeau baissé : rien. */}
              {REMISES_DES_LIGNES_PREVUES && (acompte.etat === 'acompte' || acompte.etat === 'finale') && (
                <p className="muted" style={{ marginTop: 8 }} data-remise-hors-du-devis>{REMISE_HORS_DE_LA_CHAINE_D_UN_DEVIS}</p>
              )}
              {lignesEcartees > 0 && (
                <p className="muted" style={{ marginTop: 8 }}>
                  {lignesEcartees === 1
                    ? 'Une ligne ne partira pas avec la facture, et n’entre pas dans ses totaux'
                    : `${lignesEcartees} lignes ne partiront pas avec la facture, et n’entrent pas dans ses totaux`} :
                  une ligne porte une désignation et une quantité positive.
                </p>
              )}
              {refusDeLaRemise && <p className="error-text" role="alert" data-refus="remise" style={{ marginTop: 8 }}>{pourLEspace(espace, refusDeLaRemise)}</p>}
              {avisDesReductions && (
                <p className="alerte-tva" role="status" data-avis="remises" style={{ marginTop: 8 }}>{pourLEspace(espace, avisDesReductions)}</p>
              )}
              {ARTICLES_EXPORTES && (courante == null
                ? <p className="muted" style={{ marginTop: 8 }}>Articles : Chargement…</p>
                : 'echec' in courante
                  ? (
                    <p className="error-text" style={{ marginTop: 8 }} title={lectureRatee('articles', courante.echec).infobulle}>
                      {lectureRatee('articles', courante.echec).texte} Aucun article ne peut être choisi ni enregistré d’ici ;
                      {espace === 'client' ? ' rouvre' : ' rouvrez'} la facture pour les relire.
                    </p>
                  )
                  : (
                    <>
                      <BandeauLecturePartielle
                        quoi={espace === 'client' ? 'Tes articles' : 'Les articles du dossier'} accord="lus"
                        motif={courante.lu.complete ? null : (courante.lu.motif ?? 'lecture incomplète')}
                        consequence={CONSEQUENCE_ARTICLES_PARTIELS} technique={espace === 'cabinet'}
                      />
                      {articlesEntiers != null && articlesEnCours.length === 0 && (
                        <p className="muted" style={{ marginTop: 8 }}>
                          {espace === 'client' ? 'Tu n’as encore aucun article en cours' : 'Le catalogue du dossier n’a encore aucun article en cours'}
                          {' : « Enregistrer comme article », sous une ligne saisie, en crée un.'}
                        </p>
                      )}
                    </>
                  ))}
              {messageArticle && <p role="status" style={{ marginTop: 8 }}>{messageArticle}</p>}
              {erreurArticle && !fenetreArticle && <p className="error-text" role="alert" style={{ marginTop: 8 }}>{erreurArticle}</p>}
              {refusTaxe && <p className="error-text">{pourLEspace(espace, refusTaxe)}</p>}
              {zeroSansArticle && !refusDeLaLigne && (
                <p className="alerte-tva" style={{ marginTop: 8 }}>
                  {espace === 'client'
                    ? 'Une ligne à 0 % : pour une société redevable, l’exonération se justifie par son article. Ton cabinet '
                      + 'doit le préciser, ou corrige le taux — sans lui, la facture ne peut pas être transmise à une plateforme.'
                    : 'Une ligne à 0 % : sur un dossier redevable, l’exonération se justifie par son article. Choisissez-le dans '
                      + 'l’onglet TVA du dossier, ou corrigez le taux — sans lui, la facture ne peut pas être transmise à une '
                      + 'plateforme.'}
                </p>
              )}
            </div>

            <div style={{ display: 'flex', gap: 24, marginTop: 12, marginBottom: 12, flexWrap: 'wrap' }}>
              <div><span className="muted" style={{ display: 'block' }}>Total HT</span><strong>{formatMoney(totaux.montant_ht)}</strong></div>
              <div><span className="muted" style={{ display: 'block' }}>Total TVA</span><strong>{formatMoney(totaux.montant_tva)}</strong></div>
              <div><span className="muted" style={{ display: 'block' }}>Total TTC</span><strong>{formatMoney(totaux.montant_ttc)}</strong></div>
            </div>

            <div className="field">
              <label htmlFor="mentions">Mentions légales</label>
              <textarea id="mentions" rows={3} value={mentionsLegales} onChange={(e) => setMentionsLegales(e.target.value)} />
              <span className="muted" style={{ fontSize: '0.78rem' }}>
                Proposées par défaut selon le statut de TVA du dossier — à vérifier et ajuster, ce n'est pas une garantie de conformité complète.
              </span>
              {/* Dans l'espace du client, le refus de la validation le dit déjà, plus bas : la même chose, une fois. */}
              {manqueMention && !refusDuStatut && <p className="alerte-tva" style={{ marginTop: 8 }}>{pourLEspace(espace, manqueMention)}</p>}
              {mentionAbsente && (
                <p className="alerte-tva" style={{ marginTop: 8 }}>
                  La mention « {mentionAbsente} » manque aux mentions légales.{' '}
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => ajouterMention(mentionAbsente)}>
                    Ajouter la mention
                  </button>
                </p>
              )}
              {franchiseHorsStatut && (
                <p className="alerte-tva" style={{ marginTop: 8 }}>
                  {espace === 'client'
                    ? <>Les mentions citent la franchise en base (« {MENTION_FRANCHISE} »), qui n’est pas ton statut de TVA : retire-la.</>
                    : <>Les mentions citent la franchise en base (« {MENTION_FRANCHISE} »), qui n’est pas le statut de TVA du dossier : retirez-la.</>}
                </p>
              )}
            </div>

            {/* Le client qui porte la case « Ventes » lit les notes (migration ventes_du_client) : le libellé le dit
                au-dessus du champ, condition du cabinet à son accord (lib/droitsAcces.ts). */}
            <div className="field">
              <label htmlFor="notes">{espace === 'client' ? LIBELLE_NOTES_FACTURE_CLIENT : LIBELLE_NOTES_FACTURE}</label>
              <textarea id="notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>

            {debitsImprimes && (
              <p className="muted">
                {espace === 'client'
                  ? 'La facture portera l’option pour le paiement de la TVA d’après les débits, que ton activité a prise (ton '
                    + 'cabinet l’a enregistrée) : la validation la fige.'
                  : 'La facture portera l’option pour le paiement de la TVA d’après les débits, que le dossier a prise (onglet '
                    + 'TVA) : la validation la fige.'}
              </p>
            )}
            {apercu?.cas === 'hors_plateforme' && <p className="muted">{pourLEspace(espace, apercu.message)}</p>}
            {apercu?.cas === 'transmissible' && (
              <p className="muted">Rien n’empêchera cette facture, une fois validée, de partir par une plateforme agréée.</p>
            )}
            {apercu?.cas === 'a_completer' && (
              <div className="alerte-tva" style={{ marginTop: 8 }}>
                <strong>Pour partir par une plateforme agréée</strong>, cette facture devra encore :
                <ul style={{ margin: '4px 0', paddingLeft: 18 }}>
                  {apercu.refus.map((r) => <li key={r}>{pourLEspace(espace, r)}</li>)}
                  {apercu.ailleurs > 0 && <li>régler la TVA, comme le formulaire le signale plus haut.</li>}
                  {echeanceRefusee && <li>porter sa date d’échéance, comme le formulaire le signale plus bas.</li>}
                </ul>
                Une facture validée ne se corrige plus que par un avoir : {espace === 'client' ? 'complète-la' : 'complétez-la'} avant de la
                valider si elle doit partir ainsi.
              </div>
            )}

            {/* LA FACTURE FIGE SES MENTIONS (étape A7b) : le refus de l'enregistrement, puis ce qui retient la validation ou la
                refuse, puis ce que le cabinet valide encore et qu'on lui dit. */}
            {jugementMentions?.refusDeLEnregistrement && <p className="error-text" role="alert">{jugementMentions.refusDeLEnregistrement}</p>}
            {jugementMentions && !jugementMentions.refusDeLEnregistrement && jugementMentions.retenue && (
              <p className="muted" role="status" title={jugementMentions.motifDeLaRetenue ?? undefined}>{jugementMentions.retenue}</p>
            )}
            {jugementMentions?.refusDeLaValidation && <p className="error-text" role="alert">{jugementMentions.refusDeLaValidation}</p>}
            {refusConformite && <p className="error-text" role="alert">{pourLEspace(espace, refusConformite)}</p>}
            {refusDeLAcompte && <p className="error-text" role="alert">{pourLEspace(espace, refusDeLAcompte)}</p>}
            {refusDuStatut && <p className="error-text" role="alert">{pourLEspace(espace, refusDuStatut.message)}</p>}
            {refusSansDate && <p className="error-text" role="alert">{pourLEspace(espace, refusSansDate)}</p>}
            {refusDeLaDate && <p className="error-text" role="alert">{pourLEspace(espace, refusDeLaDate.message)}</p>}
            {refusDeLAdresse && <p className="error-text" role="alert">{pourLEspace(espace, refusDeLAdresse.message)}</p>}
            {refusDeLaLigne && <p className="error-text" role="alert">{pourLEspace(espace, refusDeLaLigne.message)}</p>}
            {refusDuTotal && <p className="error-text" role="alert">{pourLEspace(espace, refusDuTotal)}</p>}
            {refusDesChampsDesLignes && <p className="error-text" role="alert">{refusDesChampsDesLignes}</p>}
            {refusInterValidation && <p className="error-text" role="alert">{pourLEspace(espace, refusInterValidation)}</p>}
            {jugementMentions?.avis.map((a) => <p key={a} className="note-info" role="note">{a}</p>)}
            {avisDuStatut && <p className="note-info" role="note">{avisDuStatut}</p>}

            {error && <p className="error-text">{pourLEspaceSiTexte(espace, error)}</p>}

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 10, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-outline" onClick={onClose} disabled={!!saving}>Annuler</button>
              <button type="submit" className="btn btn-outline" disabled={!!saving || peutEtreCreee || articleOccupe || contactOccupe || refusDesChampsDesLignes != null || refusDeLaRemise != null || refusMentions.length > 0 || refusFigeBrouillon != null || refusInterBrouillon != null}>
                {saving === 'brouillon' ? 'Enregistrement…' : 'Enregistrer le brouillon'}
              </button>
              <button type="button" className="btn btn-primary" disabled={!!saving || peutEtreCreee || articleOccupe || contactOccupe || refusDesChampsDesLignes != null || refusDeLaRemise != null || refusTaxe != null || refusDuTotal != null || refusConformite != null || refusDuStatut != null || refusSansDate != null || refusDeLaDate != null || refusDeLAdresse != null || refusDeLaLigne != null || refusMentions.length > 0 || refusFigeValidation != null || jugementSource.refus != null || refusDeLAcompte != null || refusInterValidation != null} onClick={() => enregistrer('validee')} title="Attribue un numéro définitif — la facture ne sera plus modifiable ensuite">
                {saving === 'validation' ? 'Validation…' : 'Valider la facture'}
              </button>
            </div>
          </form>
        )}
      </div>
      {fenetreContact?.genre === 'choix' && contactsEntiers != null && (
        <ContactChoixModal
          espace={espace} articleExoneration={articleExoneration} contacts={contactsEntiers} dateEmission={dateEmission}
          echeanceAffichee
          fichesLiees={portedesFichesLiees ? {
            offertes: fichesAChoisir.offertes, onChoisir: choisirFicheLiee,
            ligne: identitesCourantes == null ? 'Les clients reliés à leur dossier se lisent…'
              : identitesCourantes.etat === 'illisible'
                // La ligne est un texte : au client, la phrase seule, sans le message de la base (PRAT4-Q1).
                ? motifSelonLEspace(espace, motifDeLaLecture(
                  'Les clients reliés à leur dossier ne se proposent pas : leur identité ne s’est pas lue', identitesCourantes.motif,
                )).texte
                : ligneDesFichesTues(fichesAChoisir.parties, fichesAChoisir.illisibles),
          } : null}
          onChoisir={choisirContact} onClose={() => setFenetreContact(null)}
        />
      )}
      {fenetreContact?.genre === 'saisie' && contactsEntiers != null && (
        <ContactSaisieModal
          dossierId={dossierId} espace={espace} articleExoneration={articleExoneration} contact={null} saisieDeDepart={fenetreContact.depart}
          contacts={contactsEntiers} occupe={contactOccupe} erreur={erreurContact}
          onEnregistrer={enregistrerCommeContact} onClose={() => setFenetreContact(null)}
        />
      )}
      {fenetreContact?.genre === 'remplacer' && (() => {
        const { contact, choix, remplace } = fenetreContact
        const confirmation = confirmationDuChoixDeContact(espace, contact, remplace)
        return (
          <ConfirmationArticle
            titre={confirmation.titre} boutonLabel="Remplacer" occupe={false} refus={null} erreur={null}
            onConfirmer={() => { appliquerChoixContact(contact, choix); setFenetreContact(null) }}
            onAnnuler={() => setFenetreContact(null)}
          >
            <p>{confirmation.phrase}</p>
            <p className="muted">{confirmation.reste}</p>
          </ConfirmationArticle>
        )
      })()}
      {fenetreArticle?.genre === 'choix' && articlesEntiers != null && (
        <ArticleChoixModal
          espace={espace} articles={articlesEntiers}
          onChoisir={(a) => choisir(fenetreArticle.cle, a)} onClose={() => setFenetreArticle(null)}
        />
      )}
      {fenetreArticle?.genre === 'saisie' && articlesEntiers != null && (
        <ArticleSaisieModal
          dossierId={dossierId} espace={espace} article={null} saisieDeDepart={fenetreArticle.depart} articles={articlesEntiers}
          occupe={articleOccupe} erreur={erreurArticle}
          onEnregistrer={(saisie) => enregistrerCommeArticle(fenetreArticle.cle, saisie)} onClose={() => setFenetreArticle(null)}
        />
      )}
      {fenetreArticle?.genre === 'remplacer' && (
        <ConfirmationArticle
          titre="Remplacer le contenu de la ligne ?" boutonLabel="Remplacer" occupe={false} refus={null} erreur={null}
          onConfirmer={() => { appliquerChoix(fenetreArticle.cle, fenetreArticle.article); setFenetreArticle(null) }}
          onAnnuler={() => setFenetreArticle(null)}
        >
          <p>
            Choisir l’article « {nomDansUnRefus(fenetreArticle.article.designation)} » remplace {enumeration(fenetreArticle.remplace)} de
            cette ligne.
          </p>
          <p className="muted">La ligne reste libre : la modifier ensuite ne change pas l’article.</p>
        </ConfirmationArticle>
      )}
      {fenetreArticle?.genre === 'prix' && (() => {
        const lu = prixDeLaLigne(fenetreArticle.cle)
        if (lu == null || lu.geste.etat !== 'offert') return null
        const { geste, article } = lu
        return (
          <ConfirmationArticle
            titre="Mettre l’article à ce prix ?" boutonLabel="Mettre à ce prix" occupe={articleOccupe} refus={geste.refus} erreur={erreurArticle}
            onConfirmer={() => mettreAuPrix(fenetreArticle.cle)} onAnnuler={() => setFenetreArticle(null)}
          >
            {article != null && geste.nouveau != null && geste.ancien != null && (
              <p>
                L’article « {nomDansUnRefus(article.designation)} » passe de {formaterPrixUnitaire(geste.ancien)} à {formaterPrixUnitaire(geste.nouveau)}.
              </p>
            )}
            <p className="muted">
              {espace === 'client'
                ? 'Tes prochaines factures qui choisiront cet article prendront ce prix'
                : 'Les prochaines factures de ce dossier qui choisiront cet article prendront ce prix'}
              {' ; aucune facture déjà rédigée ne change, et rien d’autre de l’article ne bouge.'}
            </p>
          </ConfirmationArticle>
        )
      })()}
    </div>
  )
}

const overlayStyle: CSSProperties = {
  position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50, padding: 20,
}
